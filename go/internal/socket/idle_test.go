package socket

import (
	"net"
	"testing"
	"testing/synctest"
	"time"
)

// pipeListener accepts in-memory connections, which synctest can wait on.
type pipeListener struct {
	conns  chan net.Conn
	closed chan struct{}
}

func (l pipeListener) Accept() (net.Conn, error) {
	select {
	case conn := <-l.conns:
		return conn, nil
	case <-l.closed:
		return nil, net.ErrClosed
	}
}

func (l pipeListener) Close() error   { close(l.closed); return nil }
func (l pipeListener) Addr() net.Addr { return nil }

func (l pipeListener) dial(t *testing.T) net.Conn {
	bot, raw := net.Pipe()
	l.conns <- raw
	greet(t, bot, ProtocolVersion)
	return bot
}

func serveIdle(t *testing.T) (pipeListener, <-chan error) {
	listener := pipeListener{make(chan net.Conn), make(chan struct{})}
	server := NewServer("")
	server.IdleTimeout = time.Minute
	done := make(chan error, 1)
	go func() { done <- server.Serve(t.Context(), listener) }()
	return listener, done
}

func TestServeStopsWhenNoBotComes(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		began := time.Now()
		_, done := serveIdle(t)
		if err := <-done; err != nil || time.Since(began) != time.Minute {
			t.Fatalf("got %v after %v", err, time.Since(began))
		}
	})
}

func TestServeStopsOnceTheLastBotLeft(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		listener, done := serveIdle(t)
		first := listener.dial(t)
		second := listener.dial(t)
		time.Sleep(time.Hour)
		_ = first.Close()
		time.Sleep(time.Hour)
		_ = second.Close()

		// A bot that restarts in time keeps the server, and the delay starts again after it.
		time.Sleep(59 * time.Second)
		third := listener.dial(t)
		time.Sleep(time.Hour)
		began := time.Now()
		_ = third.Close()
		if err := <-done; err != nil || time.Since(began) != time.Minute {
			t.Fatalf("got %v after %v", err, time.Since(began))
		}
	})
}
