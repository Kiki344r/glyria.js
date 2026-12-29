package socket

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"io"
	"net"
	"testing"
	"testing/synctest"
	"time"
)

// Same bytes as in packages/socket/test/frame.test.ts.
const sample = "00000012" + "02" + "00000007" + "00000007" + "7b2261223a317d" + "fffe"

func TestFrameBytes(t *testing.T) {
	want, _ := hex.DecodeString(sample)
	frame := Frame{Kind: KindRequest, ID: 7, JSON: []byte(`{"a":1}`), Binary: []byte{0xff, 0xfe}}
	var got bytes.Buffer
	if err := writeFrame(&got, frame); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got.Bytes(), want) {
		t.Fatalf("got %x, want %x", got.Bytes(), want)
	}
	read, err := readFrame(&got)
	if err != nil || read.ID != 7 || string(read.JSON) != `{"a":1}` || !bytes.Equal(read.Binary, frame.Binary) {
		t.Fatalf("read %+v, %v", read, err)
	}
}

func TestReadFrameRefusesBadLengths(t *testing.T) {
	for name, header := range map[string]string{
		"too large":       "ffffffff" + "02" + "00000001" + "00000000",
		"too small":       "00000008" + "02" + "00000001" + "00000000",
		"JSON overflows":  "00000009" + "02" + "00000001" + "00000001",
		"cut in the body": "0000000a" + "02" + "00000001" + "00000001",
	} {
		data, _ := hex.DecodeString(header)
		if _, err := readFrame(bytes.NewReader(data)); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
}

func start(t *testing.T, server *Server) (net.Conn, <-chan error) {
	t.Helper()
	bot, raw := net.Pipe()
	done := make(chan error, 1)
	conn := newConn(t.Context(), raw)
	go func() { done <- conn.serve(server) }()
	t.Cleanup(func() { _ = bot.Close() })
	return bot, done
}

func greet(t *testing.T, bot net.Conn, protocol int) hello {
	t.Helper()
	body, _ := json.Marshal(hello{Protocol: protocol})
	if err := writeFrame(bot, Frame{Kind: KindHello, JSON: body}); err != nil {
		t.Fatal(err)
	}
	frame, err := readFrame(bot)
	if err != nil {
		t.Fatal(err)
	}
	var answer hello
	if err := json.Unmarshal(frame.JSON, &answer); err != nil {
		t.Fatal(err)
	}
	return answer
}

func TestHandshake(t *testing.T) {
	bot, done := start(t, NewServer("2.0.0"))
	if got := greet(t, bot, 99); got != (hello{Protocol: ProtocolVersion, Version: "2.0.0"}) {
		t.Fatalf("got %+v", got)
	}
	if err := <-done; err == nil {
		t.Fatal("another protocol version was accepted")
	}
}

func TestSilentBotIsDropped(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		_, done := start(t, NewServer(""))
		began := time.Now()
		if err := <-done; err == nil || time.Since(began) != helloTimeout {
			t.Fatalf("got %v after %v", err, time.Since(began))
		}
	})
}

func TestBotThatStopsReadingIsDropped(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		server := NewServer("")
		failed := make(chan error, 1)
		server.Handle("listen", func(r *Request) {
			go func() { failed <- r.Conn().Send("EVENT", nil) }()
		})
		bot, done := start(t, server)
		greet(t, bot, ProtocolVersion)
		_ = writeFrame(bot, Frame{Kind: KindRequest, ID: 1, JSON: []byte(`{"method":"listen"}`)})
		if err := <-failed; err == nil {
			t.Fatal("the event was sent")
		}
		<-done
	})
}

func TestCancelledRequestGetsNoAnswer(t *testing.T) {
	server := NewServer("")
	server.Handle("wait", func(r *Request) {
		go func() { <-r.Context().Done(); r.Reply([]byte(`"late"`), nil) }()
	})
	server.Handle("ping", func(r *Request) { r.Reply([]byte(`"pong"`), nil); r.Reply([]byte(`"twice"`), nil) })
	bot, _ := start(t, server)
	greet(t, bot, ProtocolVersion)
	_ = writeFrame(bot, Frame{Kind: KindRequest, ID: 1, JSON: []byte(`{"method":"wait"}`)})
	_ = writeFrame(bot, Frame{Kind: KindCancel, ID: 1})
	for id := uint32(2); id < 4; id++ {
		_ = writeFrame(bot, Frame{Kind: KindRequest, ID: id, JSON: []byte(`{"method":"ping"}`)})
		frame, err := readFrame(bot)
		if err != nil || frame.ID != id || string(frame.JSON) != `"pong"` {
			t.Fatalf("got %+v, %v", frame, err)
		}
	}
}

func TestServeStopsWithItsContext(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- NewServer("").Serve(ctx, listener) }()
	bot, err := net.Dial("tcp", listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	greet(t, bot, ProtocolVersion)
	cancel()
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if _, err := io.ReadAll(bot); err != nil {
		t.Fatal(err)
	}
}
