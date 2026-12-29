// Command testserver runs the gateway module against a fake Discord, for the tests of
// packages/gateway. Its first argument is the path of the socket. The second one is what Discord does
// with an identify: "accept", "ignore" or a close code. With "quota", no identify is left.
package main

import (
	"bytes"
	"compress/zlib"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"sync"

	"github.com/coder/websocket"

	"github.com/Kiki344r/glyria.js/go/internal/gateway"
	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

type discord struct {
	onIdentify string
	// beats receives the sequence of each heartbeat.
	beats chan int64

	mu     sync.Mutex
	conn   *websocket.Conn
	buffer bytes.Buffer
	zlib   *zlib.Writer
	// log lists what the module sent, heartbeats excluded, then its close codes.
	log []json.RawMessage
}

func (d *discord) serve(w http.ResponseWriter, r *http.Request) {
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	d.mu.Lock()
	d.conn = conn
	d.zlib = zlib.NewWriter(&d.buffer)
	d.mu.Unlock()
	d.send(`{"op":10,"d":{"heartbeat_interval":45000}}`)
	for {
		_, body, err := conn.Read(context.Background())
		if err != nil {
			d.record(fmt.Appendf(nil, `{"closeCode":%d}`, websocket.CloseStatus(err)))
			return
		}
		var received struct {
			Op   int
			Data json.RawMessage `json:"d"`
		}
		_ = json.Unmarshal(body, &received)
		if received.Op == 1 {
			sequence, _ := strconv.ParseInt(string(received.Data), 10, 64)
			d.beats <- sequence
			d.send(`{"op":11}`)
			continue
		}
		d.record(body)
		if received.Op != 2 {
			continue
		}
		if code, err := strconv.Atoi(d.onIdentify); err == nil {
			go func() { _ = conn.Close(websocket.StatusCode(code), "") }()
		} else if d.onIdentify == "accept" {
			d.send(`{"op":0,"s":1,"t":"READY","d":{"user":{"id":"42"},"session_id":"abc",` +
				`"resume_gateway_url":"ws://` + r.Host + `","application":{"id":"43"}}}`)
		}
	}
}

func (d *discord) send(payload string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.buffer.Reset()
	_, _ = d.zlib.Write([]byte(payload))
	_ = d.zlib.Flush()
	_ = d.conn.Write(context.Background(), websocket.MessageBinary, d.buffer.Bytes())
}

func (d *discord) record(entry json.RawMessage) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.log = append(d.log, entry)
}

func main() {
	fake := &discord{onIdentify: os.Args[2], beats: make(chan int64, 100)}
	web := httptest.NewServer(http.HandlerFunc(fake.serve))
	server := socket.NewServer("test")
	remaining := 1000
	if fake.onIdentify == "quota" {
		remaining = 0
	}
	gateway.New(gateway.Options{
		Version: "test",
		GatewayBot: func(context.Context, string) (json.RawMessage, error) {
			return fmt.Appendf(nil, `{"url":%q,"session_start_limit":{"total":1000,"remaining":%d,"reset_after":3600000}}`,
				strings.Replace(web.URL, "http", "ws", 1), remaining), nil
		},
	}).Register(server)
	// The parameter is a list of payloads. The answer comes once the module has received them.
	server.Handle("discord.send", func(r *socket.Request) {
		var payloads []json.RawMessage
		_ = json.Unmarshal(r.Params, &payloads)
		go func() {
			var last struct{ S int64 }
			for _, payload := range payloads {
				fake.send(string(payload))
				_ = json.Unmarshal(payload, &last)
			}
			fake.send(`{"op":1}`)
			for <-fake.beats < last.S {
			}
			r.Reply(nil, nil)
		}()
	})
	server.Handle("discord.close", func(r *socket.Request) {
		var code websocket.StatusCode
		_ = json.Unmarshal(r.Params, &code)
		fake.mu.Lock()
		conn := fake.conn
		fake.mu.Unlock()
		go func() { _ = conn.Close(code, "") }()
		r.Reply(nil, nil)
	})
	server.Handle("discord.log", func(r *socket.Request) {
		fake.mu.Lock()
		log, _ := json.Marshal(fake.log)
		fake.mu.Unlock()
		r.Reply(log, nil)
	})

	listener, err := socket.Listen(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println("ready")
	if err := server.Serve(context.Background(), listener); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
