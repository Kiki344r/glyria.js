package gateway

import (
	"bytes"
	"compress/zlib"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"
)

const heartbeatInterval = 40 * time.Second

// network is a listener without real sockets, so that the tests control the time.
type network struct {
	conns   chan net.Conn
	closed  chan struct{}
	offline atomic.Bool
	// stuck blocks the writes of the module, as a dead network does.
	stuck atomic.Bool
}

// moduleConn is the side of the module of a connection.
type moduleConn struct {
	net.Conn
	network *network
	once    sync.Once
	closed  chan struct{}
}

func (c *moduleConn) Write(body []byte) (int, error) {
	if c.network.stuck.Load() {
		<-c.closed
		return 0, net.ErrClosed
	}
	return c.Conn.Write(body)
}

func (c *moduleConn) Close() error {
	c.once.Do(func() { close(c.closed) })
	return c.Conn.Close()
}

func newNetwork() *network {
	return &network{conns: make(chan net.Conn), closed: make(chan struct{})}
}

func (n *network) dial() (net.Conn, error) {
	if n.offline.Load() {
		return nil, errors.New("network is unreachable")
	}
	local, remote := net.Pipe()
	select {
	case n.conns <- remote:
		return local, nil
	case <-n.closed:
		return nil, net.ErrClosed
	}
}

func (n *network) Accept() (net.Conn, error) {
	select {
	case conn := <-n.conns:
		return conn, nil
	case <-n.closed:
		return nil, net.ErrClosed
	}
}

func (n *network) Close() error {
	select {
	case <-n.closed:
	default:
		close(n.closed)
	}
	return nil
}

func (n *network) Addr() net.Addr { return &net.UnixAddr{} }

// discord is a fake gateway. The tests write its side of each connection.
type discord struct {
	t       *testing.T
	network *network
	client  *http.Client
	peers   chan *peer

	lookups    atomic.Int32
	remaining  atomic.Int32
	resetAfter time.Duration
	// refusal is what GET /gateway/bot fails with.
	refusal atomic.Value
}

// peer is the side of Discord of one connection.
type peer struct {
	t      *testing.T
	conn   *websocket.Conn
	host   string
	query  url.Values
	agent  string
	buffer bytes.Buffer
	zlib   *zlib.Writer
	// received holds what the module sent, and is closed at the end.
	received chan message
	code     websocket.StatusCode
}

type message struct {
	Op   int             `json:"op"`
	Data json.RawMessage `json:"d"`
	at   time.Time
}

func startDiscord(t *testing.T) *discord {
	d := &discord{t: t, network: newNetwork(), peers: make(chan *peer, 100), resetAfter: 24 * time.Hour}
	d.remaining.Store(1000)
	transport := &http.Transport{
		DialContext: func(context.Context, string, string) (net.Conn, error) {
			conn, err := d.network.dial()
			if err != nil {
				return nil, err
			}
			return &moduleConn{Conn: conn, network: d.network, closed: make(chan struct{})}, nil
		},
	}
	d.client = &http.Client{Transport: transport}
	server := &http.Server{Handler: http.HandlerFunc(d.accept)}
	go func() { _ = server.Serve(d.network) }()
	t.Cleanup(func() {
		transport.CloseIdleConnections()
		_ = server.Close()
	})
	return d
}

func (d *discord) gatewayBot(context.Context, string) (json.RawMessage, error) {
	d.lookups.Add(1)
	if err, ok := d.refusal.Load().(error); ok {
		return nil, err
	}
	return fmt.Appendf(nil, `{"url":"ws://main.test","shards":1,"session_start_limit":`+
		`{"total":1000,"remaining":%d,"reset_after":%d,"max_concurrency":1}}`,
		d.remaining.Load(), d.resetAfter.Milliseconds()), nil
}

func (d *discord) accept(w http.ResponseWriter, r *http.Request) {
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		d.t.Error(err)
		return
	}
	p := &peer{
		t: d.t, conn: conn, host: r.Host, query: r.URL.Query(), agent: r.UserAgent(),
		received: make(chan message, 1000),
	}
	p.zlib = zlib.NewWriter(&p.buffer)
	d.peers <- p
	for {
		_, body, err := conn.Read(context.Background())
		if err != nil {
			p.code = websocket.CloseStatus(err)
			close(p.received)
			_ = conn.CloseNow()
			return
		}
		received := message{at: time.Now()}
		if err := json.Unmarshal(body, &received); err != nil {
			d.t.Error(err)
		}
		p.received <- received
	}
}

// next waits for the next connection of the module.
func (d *discord) next() *peer {
	d.t.Helper()
	select {
	case p := <-d.peers:
		return p
	case <-time.After(48 * time.Hour):
		d.t.Fatal("the module did not connect")
		return nil
	}
}

// none checks that the module does not connect for a while.
func (d *discord) none(duration time.Duration) {
	d.t.Helper()
	select {
	case <-d.peers:
		d.t.Fatal("the module connected")
	case <-time.After(duration):
	}
}

// open accepts a connection and its new session.
func (d *discord) open() *peer {
	d.t.Helper()
	p := d.next()
	p.hello()
	p.expect(opIdentify)
	p.ready()
	return p
}

func (p *peer) compress(payload string) []byte {
	p.buffer.Reset()
	_, _ = p.zlib.Write([]byte(payload))
	_ = p.zlib.Flush()
	return bytes.Clone(p.buffer.Bytes())
}

func (p *peer) write(body []byte) {
	p.t.Helper()
	if err := p.conn.Write(context.Background(), websocket.MessageBinary, body); err != nil {
		p.t.Fatal(err)
	}
}

func (p *peer) send(payload string) {
	p.t.Helper()
	p.write(p.compress(payload))
}

func (p *peer) hello() {
	p.t.Helper()
	p.send(fmt.Sprintf(`{"op":10,"d":{"heartbeat_interval":%d},"s":null,"t":null}`, heartbeatInterval.Milliseconds()))
}

func (p *peer) ready() {
	p.t.Helper()
	p.event(1, "READY", `{"v":10,"user":{"id":"42"},"guilds":[],"session_id":"abc",`+
		`"resume_gateway_url":"ws://resume.test","application":{"id":"43","flags":0}}`)
}

func (p *peer) event(sequence int, name, data string) {
	p.t.Helper()
	p.send(fmt.Sprintf(`{"op":0,"d":%s,"s":%d,"t":%q}`, data, sequence, name))
}

// close closes with a code, as Discord does. Zero cuts the network instead.
func (p *peer) close(code websocket.StatusCode) {
	if code == 0 {
		_ = p.conn.CloseNow()
		return
	}
	_ = p.conn.Close(code, "")
}

// expect returns the next message, which must have an opcode. Heartbeats are answered and skipped.
func (p *peer) expect(op int) message {
	p.t.Helper()
	for {
		select {
		case received, ok := <-p.received:
			if !ok {
				p.t.Fatalf("got close code %d instead of opcode %d", p.code, op)
			}
			if received.Op == op {
				return received
			}
			if received.Op != opHeartbeat {
				p.t.Fatalf("got opcode %d (%s) instead of %d", received.Op, received.Data, op)
			}
			p.send(`{"op":11}`)
		case <-time.After(time.Hour):
			p.t.Fatalf("no opcode %d", op)
		}
	}
}

// expectClose returns the close code used by the module.
func (p *peer) expectClose() websocket.StatusCode {
	p.t.Helper()
	timeout := time.After(time.Hour)
	for {
		select {
		case _, ok := <-p.received:
			if !ok {
				return p.code
			}
		case <-timeout:
			p.t.Fatal("the module did not close the connection")
		}
	}
}

// expectResume accepts a connection that must resume from a sequence.
func (d *discord) expectResume(sequence int) *peer {
	d.t.Helper()
	p := d.next()
	if p.host != "resume.test" {
		d.t.Fatalf("resumed on %s", p.host)
	}
	p.hello()
	want := fmt.Sprintf(`{"seq":%d,"session_id":"abc","token":"token"}`, sequence)
	if got := string(p.expect(opResume).Data); got != want {
		d.t.Fatalf("got resume %s, want %s", got, want)
	}
	p.event(sequence+1, "RESUMED", "{}")
	return p
}

// expectIdentify accepts a connection that must start a new session.
func (d *discord) expectIdentify() *peer {
	d.t.Helper()
	p := d.next()
	if p.host != "main.test" {
		d.t.Fatalf("identified on %s", p.host)
	}
	p.hello()
	p.expect(opIdentify)
	p.ready()
	return p
}
