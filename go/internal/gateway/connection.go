package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"runtime"
	"strconv"
	"time"

	"github.com/coder/websocket"

	"github.com/Kiki344r/glyria.js/go/internal/events"
)

const (
	opDispatch       = 0
	opHeartbeat      = 1
	opIdentify       = 2
	opResume         = 6
	opReconnect      = 7
	opInvalidSession = 9
	opHello          = 10
	opHeartbeatACK   = 11
)

const (
	helloTimeout = 20 * time.Second
	writeTimeout = 10 * time.Second
	// closeCodeTimeout is how long to look for the close code after a write failed.
	closeCodeTimeout = 5 * time.Second
	// closeToResume keeps the session open on the side of Discord, unlike 1000 and 1001.
	closeToResume websocket.StatusCode = 4000
)

var (
	errStopped        = errors.New("the gateway stops")
	errNoHello        = errors.New("Discord did not send HELLO")
	errNoACK          = errors.New("Discord did not acknowledge the last heartbeat")
	errReconnect      = errors.New("Discord asked to reconnect")
	errInvalidSession = errors.New("Discord invalidated the session")
)

// connection is one WebSocket with Discord. A single goroutine sends everything and owns the
// fields, while another one reads.
type connection struct {
	shard    *shard
	conn     *websocket.Conn
	received chan payload
	// closed gets the error that ended the reads.
	closed chan error
	// stop ends the reads when nobody receives the payloads any more.
	stop chan struct{}

	// heartbeat waits for HELLO at first.
	heartbeat *time.Timer
	// interval is zero until HELLO.
	interval     time.Duration
	acknowledged bool

	// ready becomes true after READY or RESUMED. Commands can then be sent.
	ready   bool
	readyAt time.Time
	limit   sendLimit
	// retry fires when the limit allows the next command.
	retry *time.Timer
	// latePresence is a presence too large for the identify.
	latePresence json.RawMessage
}

func newConnection(shard *shard, conn *websocket.Conn) *connection {
	return &connection{
		shard:        shard,
		conn:         conn,
		received:     make(chan payload),
		closed:       make(chan error, 1),
		stop:         make(chan struct{}),
		acknowledged: true,
	}
}

// run uses the connection until it ends, and returns the reason.
func (c *connection) run() error {
	c.heartbeat = time.NewTimer(helloTimeout)
	defer c.heartbeat.Stop()
	c.retry = time.NewTimer(0)
	defer c.retry.Stop()
	go c.read()

	err := c.loop()
	close(c.stop)
	if c.shard.ended() {
		// Wait, because the process may exit right after.
		_ = c.conn.Close(websocket.StatusNormalClosure, "")
	} else {
		// Discord may be unreachable: do not wait for its answer to resume elsewhere.
		go func() { _ = c.conn.Close(closeToResume, "") }()
	}
	return err
}

func (c *connection) read() {
	decoder := newDecoder(c.conn)
	for {
		payload, err := decoder.next()
		if err != nil {
			c.closed <- err
			return
		}
		select {
		case c.received <- payload:
		case <-c.stop:
			return
		}
	}
}

func (c *connection) loop() error {
	for {
		// Commands wait for the session, and for the limit when it is reached.
		var changed <-chan struct{}
		if c.ready {
			changed = c.shard.outbox.changed
		}
		var err error
		select {
		case <-c.shard.ctx.Done():
			return errStopped
		case err = <-c.closed:
			return err
		case payload := <-c.received:
			err = c.handle(payload)
		case <-c.heartbeat.C:
			err = c.beat()
		case <-changed:
			err = c.sendCommand()
		case <-c.retry.C:
			err = c.sendCommand()
		}
		if err != nil {
			return err
		}
	}
}

func (c *connection) handle(received payload) error {
	switch received.Op {
	case opHello:
		return c.hello(received.Data)
	case opDispatch:
		return c.dispatch(received)
	case opHeartbeat:
		return c.sendHeartbeat()
	case opHeartbeatACK:
		c.acknowledged = true
	case opReconnect:
		return errReconnect
	case opInvalidSession:
		if string(received.Data) != "true" {
			c.shard.forget()
		}
		return errInvalidSession
	}
	return nil
}

func (c *connection) hello(data json.RawMessage) error {
	var hello struct {
		Interval int64 `json:"heartbeat_interval"`
	}
	if err := json.Unmarshal(data, &hello); err != nil || hello.Interval <= 0 {
		return fmt.Errorf("invalid HELLO: %s", data)
	}
	if c.interval != 0 {
		return errors.New("Discord sent HELLO twice")
	}
	c.interval = time.Duration(hello.Interval) * time.Millisecond
	c.heartbeat.Reset(rand.N(c.interval))
	if c.shard.sessionID != "" {
		return c.resume()
	}
	return c.identify()
}

func (c *connection) dispatch(received payload) error {
	shard := c.shard
	if received.Name == "READY" {
		if err := c.start(received.Data); err != nil {
			return err
		}
	}
	if received.Sequence != nil {
		shard.sequence = received.Sequence
	}
	shard.queue.Push(events.Event{ShardID: shardID, Name: received.Name, Data: received.Data})
	if received.Name != "READY" && received.Name != "RESUMED" {
		return nil
	}
	c.ready = true
	c.readyAt = time.Now()
	shard.solved()
	if received.Name == "READY" && !shard.hasStarted() {
		close(shard.started)
	}
	if c.latePresence != nil {
		c.limit.count()
		if err := c.write(encode(opPresence, c.latePresence)); err != nil {
			return err
		}
	}
	return c.sendCommand()
}

// start keeps what READY says about the new session.
func (c *connection) start(data json.RawMessage) error {
	var ready struct {
		User        json.RawMessage `json:"user"`
		SessionID   string          `json:"session_id"`
		ResumeURL   string          `json:"resume_gateway_url"`
		Application struct {
			ID string `json:"id"`
		} `json:"application"`
	}
	if err := json.Unmarshal(data, &ready); err != nil {
		return fmt.Errorf("invalid READY: %w", err)
	}
	if ready.SessionID == "" || ready.ResumeURL == "" || len(ready.User) == 0 {
		return errors.New("invalid READY: user, session_id or resume_gateway_url is missing")
	}
	c.shard.sessionID = ready.SessionID
	c.shard.resumeURL = ready.ResumeURL
	// Other goroutines read these fields once the shard has started.
	if !c.shard.hasStarted() {
		c.shard.user = ready.User
		c.shard.applicationID = ready.Application.ID
	}
	return nil
}

func (c *connection) identify() error {
	type properties struct {
		OS      string `json:"os"`
		Browser string `json:"browser"`
		Device  string `json:"device"`
	}
	data := struct {
		Token      string          `json:"token"`
		Intents    uint64          `json:"intents"`
		Properties properties      `json:"properties"`
		Shard      [2]int          `json:"shard"`
		Presence   json.RawMessage `json:"presence,omitempty"`
	}{
		Token:      c.shard.account.token,
		Intents:    c.shard.intents,
		Properties: properties{runtime.GOOS, "glyria.js", "glyria.js"},
		Shard:      [2]int{shardID, shardCount},
		Presence:   c.shard.presence,
	}
	body, err := json.Marshal(data)
	if err != nil {
		return err
	}
	payload := encode(opIdentify, body)
	if len(payload) > maxPayload && data.Presence != nil {
		c.latePresence, data.Presence = data.Presence, nil
		if body, err = json.Marshal(data); err != nil {
			return err
		}
		payload = encode(opIdentify, body)
	}
	c.shard.account.identified()
	return c.write(payload)
}

func (c *connection) resume() error {
	body, err := json.Marshal(map[string]any{
		"token":      c.shard.account.token,
		"session_id": c.shard.sessionID,
		"seq":        c.shard.sequence,
	})
	if err != nil {
		return err
	}
	return c.write(encode(opResume, body))
}

// beat runs at each interval. Before HELLO, it means that Discord is silent.
func (c *connection) beat() error {
	if c.interval == 0 {
		return errNoHello
	}
	if !c.acknowledged {
		return errNoACK
	}
	c.heartbeat.Reset(c.interval)
	// Only these heartbeats count: one that Discord asked for could be a moment old, with its
	// acknowledgement still on the way.
	c.acknowledged = false
	return c.sendHeartbeat()
}

func (c *connection) sendHeartbeat() error {
	sequence := []byte("null")
	if c.shard.sequence != nil {
		sequence = strconv.AppendInt(nil, *c.shard.sequence, 10)
	}
	return c.write(encode(opHeartbeat, sequence))
}

// sendCommand sends the next command only, so that a long list leaves room for the heartbeats.
func (c *connection) sendCommand() error {
	if !c.ready {
		return nil
	}
	command := c.shard.outbox.first()
	if command == nil {
		return nil
	}
	if wait := c.limit.wait(); wait > 0 {
		c.retry.Reset(wait)
		return nil
	}
	// After a failure, the command stays first and goes through the next connection.
	c.limit.count()
	if err := c.write(command.payload); err != nil {
		return err
	}
	if command.op == opPresence {
		c.shard.presence = command.data
	}
	c.shard.outbox.sent()
	command.finish(nil)
	c.retry.Reset(0)
	return nil
}

func (c *connection) write(payload []byte) error {
	ctx, cancel := context.WithTimeout(context.Background(), writeTimeout)
	defer cancel()
	err := c.conn.Write(ctx, websocket.MessageText, payload)
	if err == nil {
		return nil
	}
	// Discord may have closed the connection just before. Its close code says what to do next. The
	// payloads skipped here come again with the resume, because their sequence was not kept.
	timeout := time.NewTimer(closeCodeTimeout)
	defer timeout.Stop()
	for {
		select {
		case <-c.received:
		case err := <-c.closed:
			return err
		case <-timeout.C:
			return err
		}
	}
}
