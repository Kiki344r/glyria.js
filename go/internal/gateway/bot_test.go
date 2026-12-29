package gateway

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

const connectParams = `{"token":"token","intents":513}`

// stage runs a service between a fake Discord and fake bots.
type stage struct {
	t       *testing.T
	discord *discord
	service *Service
	bots    *network
}

// bot is a client of the local socket.
type bot struct {
	t       *testing.T
	conn    net.Conn
	lastID  uint32
	answers chan answer
	events  chan event
	closed  chan struct{}
}

type answer struct {
	id     uint32
	failed bool
	body   json.RawMessage
}

type event struct {
	Name string          `json:"name"`
	Data json.RawMessage `json:"data"`
}

func onStage(t *testing.T, test func(t *testing.T, s *stage)) {
	synctest.Test(t, func(t *testing.T) {
		discord := startDiscord(t)
		service := New(Options{Version: "2.0.0", GatewayBot: discord.gatewayBot})
		service.client = discord.client
		server := socket.NewServer("2.0.0")
		service.Register(server)
		s := &stage{t, discord, service, newNetwork()}
		ctx, cancel := context.WithCancel(context.Background())
		served := make(chan struct{})
		go func() { defer close(served); _ = server.Serve(ctx, s.bots) }()
		t.Cleanup(func() {
			service.Close(context.Background())
			cancel()
			<-served
		})
		test(t, s)
	})
}

// bot opens a connection, and reads everything it receives.
func (s *stage) bot() *bot {
	s.t.Helper()
	b := s.silentBot()
	go b.receive()
	s.t.Cleanup(b.leave)
	return b
}

// silentBot opens a connection that reads nothing.
func (s *stage) silentBot() *bot {
	s.t.Helper()
	conn, err := s.bots.dial()
	if err != nil {
		s.t.Fatal(err)
	}
	b := &bot{
		t: s.t, conn: conn, answers: make(chan answer, 1000), events: make(chan event, 10_000),
		closed: make(chan struct{}),
	}
	b.write(socket.KindHello, 0, `{"protocol":1}`)
	if kind, _, _ := b.read(); kind != socket.KindHello {
		s.t.Fatalf("got kind %d instead of a hello", kind)
	}
	return b
}

func (b *bot) receive() {
	defer close(b.closed)
	for {
		kind, id, body := b.read()
		switch kind {
		case socket.KindEvent:
			var received event
			_ = json.Unmarshal(body, &received)
			b.events <- received
		case 0:
			return
		default:
			b.answers <- answer{id, kind == socket.KindError, body}
		}
	}
}

// connected returns a bot with an open session.
func (s *stage) connected() (*bot, *peer) {
	s.t.Helper()
	b := s.bot()
	id := b.request("gateway.connect", connectParams)
	p := s.discord.open()
	b.succeed(id)
	b.expectEvent("READY")
	// The queue must know that the event arrived, or the next bot would get it too.
	synctest.Wait()
	return b, p
}

func (b *bot) write(kind socket.Kind, id uint32, body string) {
	b.t.Helper()
	frame := binary.BigEndian.AppendUint32(nil, uint32(9+len(body)))
	frame = append(frame, byte(kind))
	frame = binary.BigEndian.AppendUint32(frame, id)
	frame = binary.BigEndian.AppendUint32(frame, uint32(len(body)))
	if _, err := b.conn.Write(append(frame, body...)); err != nil {
		b.t.Fatal(err)
	}
}

// read returns a zero kind at the end.
func (b *bot) read() (socket.Kind, uint32, json.RawMessage) {
	var header [13]byte
	if _, err := io.ReadFull(b.conn, header[:]); err != nil {
		return 0, 0, nil
	}
	body := make([]byte, binary.BigEndian.Uint32(header[:])-9)
	if _, err := io.ReadFull(b.conn, body); err != nil {
		return 0, 0, nil
	}
	return socket.Kind(header[4]), binary.BigEndian.Uint32(header[5:]), body
}

func (b *bot) leave() { _ = b.conn.Close(); <-b.closed }

func (b *bot) request(method, params string) uint32 {
	b.t.Helper()
	b.lastID++
	b.write(socket.KindRequest, b.lastID, `{"method":"`+method+`","params":`+params+`}`)
	return b.lastID
}

func (b *bot) command(op int, data string) uint32 {
	b.t.Helper()
	body, _ := json.Marshal(map[string]any{
		"shardId": 0, "command": map[string]any{"op": op, "d": json.RawMessage(data)},
	})
	return b.request("gateway.send", string(body))
}

func (b *bot) answer(id uint32) answer {
	b.t.Helper()
	select {
	case received := <-b.answers:
		if received.id != id {
			b.t.Fatalf("got the answer of request %d (%s) instead of %d", received.id, received.body, id)
		}
		return received
	case <-time.After(48 * time.Hour):
		b.t.Fatalf("no answer to request %d", id)
		return answer{}
	}
}

func (b *bot) succeed(id uint32) json.RawMessage {
	b.t.Helper()
	received := b.answer(id)
	if received.failed {
		b.t.Fatalf("request failed: %s", received.body)
	}
	return received.body
}

func (b *bot) fail(id uint32, code string) string {
	b.t.Helper()
	received := b.answer(id)
	var failure struct{ Code string }
	_ = json.Unmarshal(received.body, &failure)
	if !received.failed || failure.Code != code {
		b.t.Fatalf("got %s instead of %s", received.body, code)
	}
	return string(received.body)
}

func (b *bot) next() event {
	b.t.Helper()
	select {
	case received := <-b.events:
		return received
	case <-time.After(48 * time.Hour):
		b.t.Fatal("no event")
		return event{}
	}
}

// expectEvent returns the data of the next event of Discord, which must have a name.
func (b *bot) expectEvent(name string) string {
	b.t.Helper()
	received := b.next()
	var body struct {
		ShardID *int            `json:"shardId"`
		Name    string          `json:"name"`
		Data    json.RawMessage `json:"data"`
	}
	_ = json.Unmarshal(received.Data, &body)
	if received.Name != "gateway.event" || body.Name != name || body.ShardID == nil || *body.ShardID != 0 {
		b.t.Fatalf("got %s %s instead of %s", received.Name, received.Data, name)
	}
	return string(body.Data)
}

// expectWarning checks that the next event is a warning with some texts, and without the token.
func (b *bot) expectWarning(texts ...string) {
	b.t.Helper()
	received := b.next()
	for _, text := range texts {
		if received.Name != "gateway.warning" || !strings.Contains(string(received.Data), text) {
			b.t.Fatalf("got %s %s instead of a warning with %q", received.Name, received.Data, text)
		}
	}
	if strings.Contains(string(received.Data), `"token"`) {
		b.t.Fatalf("the token is in %s", received.Data)
	}
}
