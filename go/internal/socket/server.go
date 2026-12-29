package socket

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"sync"
	"time"
)

// Handler answers a request with Reply or Fail, now or later from another goroutine.
//
// Handlers of a connection run one at a time, in the order the bot sent the requests. A handler
// must not block: it would delay every other request.
type Handler func(request *Request)

// Request is a call from the bot.
type Request struct {
	// Params is the JSON of the parameters. Empty when there are none.
	Params json.RawMessage
	// Binary holds the files of the request.
	Binary []byte

	conn *Conn
	ctx  context.Context
	id   uint32
}

// Conn returns the connection of the bot that sent the request.
func (r *Request) Conn() *Conn { return r.conn }

// Context ends when the request is answered or cancelled, or when the bot leaves.
func (r *Request) Context() context.Context { return r.ctx }

// Reply sends the result. An empty result reads as undefined. Nothing is sent when the request
// was cancelled or already answered.
func (r *Request) Reply(result json.RawMessage, binary []byte) {
	r.answer(Frame{Kind: KindResponse, ID: r.id, JSON: result, Binary: binary})
}

// Fail sends an error. Nothing is sent when the request was cancelled or already answered.
func (r *Request) Fail(failure *Error) {
	body, err := json.Marshal(failure)
	if err != nil {
		body, _ = json.Marshal(&Error{Code: failure.Code, Message: failure.Message})
	}
	r.answer(Frame{Kind: KindError, ID: r.id, JSON: body})
}

func (r *Request) answer(frame Frame) {
	if !r.conn.finish(r.id) {
		return
	}
	// Any other failure closes the connection, and the bot sees it.
	if err := r.conn.write(frame); errors.Is(err, ErrFrameTooLarge) {
		_ = r.conn.writeJSON(KindError, r.id, &Error{Code: "too_large", Message: "The response is too large."})
	}
}

// Server answers the requests of the bots that connect to a socket.
type Server struct {
	// IdleTimeout makes Serve return once no bot has been connected for that long. Zero means never.
	// Set it before Serve.
	IdleTimeout time.Duration

	version  string
	handlers map[string]Handler
	// address and keyFile are set by RequireKey.
	address string
	keyFile string
}

// NewServer creates a server. The version is the one of Glyria.js, sent to the bots.
func NewServer(version string) *Server {
	return &Server{version: version, handlers: map[string]Handler{}}
}

// Handle registers the handler of a method. Call it before Serve.
func (s *Server) Handle(method string, handler Handler) { s.handlers[method] = handler }

// RequireKey makes the server and the bot prove to each other that they know the key kept in a
// file, which only the user can read. The address is the one given to Listen. Call it before Serve.
//
// The file is read for each bot, so that it can be created again while the server runs.
func (s *Server) RequireKey(address, keyFile string) { s.address, s.keyFile = address, keyFile }

// Serve accepts bots until the context ends or the server stayed idle for IdleTimeout, then closes
// their connections and the listener.
func (s *Server) Serve(ctx context.Context, listener net.Listener) error {
	ctx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(ctx, func() { _ = listener.Close() })
	defer stop()
	var bots sync.WaitGroup
	defer bots.Wait()
	defer cancel()
	idle := watchIdle(s.IdleTimeout, cancel)
	defer idle.stop()
	for {
		raw, err := listener.Accept()
		if err != nil {
			if ctx.Err() != nil {
				return nil
			}
			return err
		}
		// A bot that leaves or misbehaves only loses its own connection.
		idle.connected()
		bots.Go(func() {
			defer idle.left()
			_ = newConn(ctx, raw).serve(s)
		})
	}
}
