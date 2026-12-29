package socket

import (
	"bufio"
	"context"
	"crypto/hmac"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"sync"
	"time"
)

const (
	helloTimeout = 5 * time.Second
	// writeTimeout is how long a bot can stop reading before it is considered dead.
	writeTimeout = 30 * time.Second
)

// Error is a failure the bot can understand.
type Error struct {
	// Code identifies the failure, such as "unknown_method".
	Code string `json:"code"`
	// Message explains the failure to the developer.
	Message string `json:"message"`
	// Data carries details that depend on the code.
	Data any `json:"data,omitempty"`
}

func (e *Error) Error() string { return e.Message }

// hello opens a connection. Its fields, and the exchange of handshake, must never change: any
// version of Glyria.js has to be able to stop the process of another one.
type hello struct {
	Protocol int    `json:"protocol,omitempty"`
	Version  string `json:"version,omitempty"`
	// Nonce asks the other side to prove that it knows the key.
	Nonce string `json:"nonce,omitempty"`
	// Proof answers the nonce of the other side.
	Proof string `json:"proof,omitempty"`
}

// Conn is the connection of one bot. Its methods can be called from any goroutine.
type Conn struct {
	raw     net.Conn
	ctx     context.Context
	cancel  context.CancelFunc
	writing sync.Mutex

	mu      sync.Mutex
	pending map[uint32]context.CancelFunc
}

func newConn(ctx context.Context, raw net.Conn) *Conn {
	ctx, cancel := context.WithCancel(ctx)
	conn := &Conn{raw: raw, ctx: ctx, cancel: cancel, pending: map[uint32]context.CancelFunc{}}
	// Closing the socket is what unblocks reads and writes.
	context.AfterFunc(ctx, func() { _ = raw.Close() })
	return conn
}

// Done is closed when the bot is gone.
func (c *Conn) Done() <-chan struct{} { return c.ctx.Done() }

// Send sends an event to the bot, and blocks while the bot is late.
// Data is sent as is, so the JSON received from Discord does not have to be decoded.
func (c *Conn) Send(name string, data json.RawMessage) error {
	body, err := json.Marshal(name)
	if err != nil {
		return err
	}
	if len(data) == 0 {
		data = json.RawMessage("null")
	}
	event := make([]byte, 0, len(body)+len(data)+len(`{"name":,"data":}`))
	event = append(event, `{"name":`...)
	event = append(event, body...)
	event = append(event, `,"data":`...)
	event = append(event, data...)
	event = append(event, '}')
	return c.write(Frame{Kind: KindEvent, JSON: event})
}

func (c *Conn) write(frame Frame) error {
	c.writing.Lock()
	defer c.writing.Unlock()
	if err := c.raw.SetWriteDeadline(time.Now().Add(writeTimeout)); err != nil {
		return err
	}
	err := writeFrame(c.raw, frame)
	if err != nil && !errors.Is(err, ErrFrameTooLarge) {
		// A frame cut in the middle makes everything after it unreadable.
		c.cancel()
	}
	return err
}

func (c *Conn) writeJSON(kind Kind, id uint32, value any) error {
	body, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return c.write(Frame{Kind: kind, ID: id, JSON: body})
}

// serve reads the frames of the bot until it leaves.
func (c *Conn) serve(server *Server) error {
	defer c.cancel()
	reader := bufio.NewReader(c.raw)
	if err := c.handshake(reader, server); err != nil {
		return err
	}
	for {
		frame, err := readFrame(reader)
		if err != nil {
			return err
		}
		switch frame.Kind {
		case KindRequest:
			if err := c.handle(server, frame); err != nil {
				return err
			}
		case KindCancel:
			c.finish(frame.ID)
		default:
			return fmt.Errorf("unexpected frame kind %d", frame.Kind)
		}
	}
}

func (c *Conn) handshake(reader *bufio.Reader, server *Server) error {
	if err := c.raw.SetReadDeadline(time.Now().Add(helloTimeout)); err != nil {
		return err
	}
	received, err := readHello(reader)
	if err != nil {
		return err
	}
	answer := hello{Protocol: ProtocolVersion, Version: server.version}
	var key []byte
	if server.keyFile != "" {
		if key, err = readKey(server.keyFile); err != nil {
			return err
		}
		answer.Nonce = newNonce()
		answer.Proof = prove(key, serverRole, server.address, received.Nonce)
	}
	// Answer even when versions differ, so that the bot can explain the problem.
	if err := c.writeJSON(KindHello, 0, answer); err != nil {
		return err
	}
	if received.Protocol != ProtocolVersion {
		return fmt.Errorf("the bot uses protocol %d instead of %d", received.Protocol, ProtocolVersion)
	}
	// The bot sends its proof along with its first requests, without waiting for an answer.
	if key != nil {
		second, err := readHello(reader)
		if err != nil {
			return err
		}
		if !hmac.Equal([]byte(second.Proof), []byte(prove(key, botRole, server.address, answer.Nonce))) {
			return errors.New("the bot does not know the key")
		}
	}
	return c.raw.SetReadDeadline(time.Time{})
}

func readHello(reader *bufio.Reader) (hello, error) {
	var received hello
	frame, err := readFrame(reader)
	if err != nil {
		return received, err
	}
	if frame.Kind != KindHello || json.Unmarshal(frame.JSON, &received) != nil {
		return received, errors.New("the connection must start with a hello")
	}
	return received, nil
}

func (c *Conn) handle(server *Server, frame Frame) error {
	var call struct {
		Method string          `json:"method"`
		Params json.RawMessage `json:"params"`
	}
	if err := json.Unmarshal(frame.JSON, &call); err != nil {
		return fmt.Errorf("invalid request: %w", err)
	}
	// Only this goroutine adds requests, so the ID stays free until it is added below.
	c.mu.Lock()
	_, used := c.pending[frame.ID]
	c.mu.Unlock()
	if used {
		return fmt.Errorf("request ID %d is already used", frame.ID)
	}
	ctx, cancel := context.WithCancel(c.ctx)
	c.mu.Lock()
	c.pending[frame.ID] = cancel
	c.mu.Unlock()

	request := &Request{Params: call.Params, Binary: frame.Binary, conn: c, ctx: ctx, id: frame.ID}
	handler, ok := server.handlers[call.Method]
	if !ok {
		request.Fail(&Error{Code: "unknown_method", Message: fmt.Sprintf("Unknown method %q.", call.Method)})
		return nil
	}
	handler(request)
	return nil
}

// finish forgets a request, and tells whether the bot was still waiting for it.
func (c *Conn) finish(id uint32) bool {
	c.mu.Lock()
	cancel, ok := c.pending[id]
	delete(c.pending, id)
	c.mu.Unlock()
	if ok {
		cancel()
	}
	return ok
}
