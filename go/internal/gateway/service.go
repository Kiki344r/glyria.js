// Package gateway keeps the bot connected to Discord, and forwards its events.
//
// The TypeScript side is packages/gateway.
package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"

	"github.com/Kiki344r/glyria.js/go/internal/events"
	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

// The bot uses a single shard.
const (
	shardID    = 0
	shardCount = 1
)

const (
	codeFatal   = "gateway_fatal"
	codeFailed  = "gateway_failed"
	codeInvalid = "gateway_invalid"
)

// ErrUnauthorized tells that Discord refused the token.
var ErrUnauthorized = errors.New("Discord refused the bot token")

// Options configures a Service.
type Options struct {
	// Version is the one of Glyria.js, sent to Discord.
	Version string
	// GatewayBot calls GET /gateway/bot. It returns ErrUnauthorized when the token is refused.
	GatewayBot func(ctx context.Context, token string) (json.RawMessage, error)
}

// Service holds the session of the bot with Discord. The session outlives the bot process, so that
// a restarted bot finds it still open.
type Service struct {
	options Options
	// client opens the WebSockets. Nil means the default one.
	client *http.Client

	mu      sync.Mutex
	closed  bool
	account *account
	// shard is the last one that was started. It may have ended.
	shard *shard
	bot   *attachedBot
}

// attachedBot is the last bot that connected.
type attachedBot struct {
	conn *socket.Conn
	// ctx ends when the bot detaches or is replaced. It does not when the bot leaves: see conn.
	ctx     context.Context
	release context.CancelFunc
	detach  func()
}

func (b *attachedBot) gone() bool {
	select {
	case <-b.conn.Done():
		return true
	case <-b.ctx.Done():
		return true
	default:
		return false
	}
}

type connectOptions struct {
	Token    string          `json:"token"`
	Intents  uint64          `json:"intents"`
	Presence json.RawMessage `json:"presence"`
}

type connectResult struct {
	User          json.RawMessage `json:"user"`
	ApplicationID string          `json:"applicationId"`
	ShardCount    int             `json:"shardCount"`
	Dropped       int             `json:"dropped"`
}

type fatal struct {
	CloseCode int `json:"closeCode"`
	ShardID   int `json:"shardId"`
}

// New creates a service. It does nothing until a bot connects.
func New(options Options) *Service { return &Service{options: options} }

// Register adds the methods of the gateway to a server.
func (s *Service) Register(server *socket.Server) {
	server.Handle("gateway.connect", s.connect)
	server.Handle("gateway.send", s.send)
	server.Handle("gateway.detach", s.detach)
	server.Handle("gateway.disconnect", s.disconnect)
}

// Close ends the session and refuses new bots. The bot appears offline.
func (s *Service) Close(ctx context.Context) {
	s.mu.Lock()
	s.closed = true
	shard := s.shard
	s.mu.Unlock()
	if shard == nil {
		return
	}
	shard.cancel()
	select {
	case <-shard.done:
	case <-ctx.Done():
	}
}

func (s *Service) connect(request *socket.Request) {
	var options connectOptions
	if err := json.Unmarshal(request.Params, &options); err != nil || options.Token == "" {
		request.Fail(&socket.Error{
			Code:    codeFailed,
			Message: "Invalid options: `token` must be a non-empty string and `intents` a positive integer.",
		})
		return
	}
	if string(options.Presence) == "null" {
		options.Presence = nil
	}
	var presence *command
	if options.Presence != nil {
		var failure *socket.Error
		if presence, failure = newCommand(opPresence, options.Presence); failure != nil {
			request.Fail(failure)
			return
		}
	}

	if !s.attach(request, options, presence) {
		request.Fail(&socket.Error{Code: codeFailed, Message: "Glyria is stopping. Start the bot again."})
	}
}

// attach gives the session to a bot, and opens it if needed. It returns false once closed.
func (s *Service) attach(request *socket.Request, options connectOptions, presence *command) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return false
	}
	if s.shard == nil || s.shard.ended() ||
		s.account.token != options.Token || s.shard.intents != options.Intents {
		s.open(options)
	} else {
		if s.shard.problem != "" {
			go sendWarning(request.Conn(), s.shard.problem)
		}
		if presence != nil {
			// The session is reused, but the code of the bot may ask for another presence now.
			presence.ctx = s.shard.ctx
			s.shard.outbox.push(presence)
		}
	}
	if s.bot != nil {
		s.bot.release()
	}
	bot := &attachedBot{conn: request.Conn()}
	bot.ctx, bot.release = context.WithCancel(context.Background())
	var dropped int
	dropped, bot.detach = s.shard.queue.Attach(deliverTo(bot.conn))
	s.bot = bot
	go s.follow(request, bot, s.shard, dropped)
	return true
}

// open starts a session, after the end of the previous one.
func (s *Service) open(options connectOptions) {
	var previous <-chan struct{}
	if s.shard != nil {
		s.shard.cancel()
		previous = s.shard.done
	}
	if s.account == nil || s.account.token != options.Token {
		s.account = &account{token: options.Token, gatewayBot: s.options.GatewayBot, queue: events.NewQueue()}
	}
	shard := newShard(s.account, options, dialer{version: s.options.Version, client: s.client})
	shard.warn = func(message string, lasting bool) bool { return s.warn(shard, message, lasting) }
	shard.solved = func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		shard.problem = ""
	}
	s.shard = shard
	go shard.run(previous)
}

// warn is the warner of a shard.
func (s *Service) warn(shard *shard, message string, lasting bool) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if lasting {
		shard.problem = message
	}
	if s.shard != shard || s.bot.gone() {
		return false
	}
	go sendWarning(s.bot.conn, message)
	return true
}

func sendWarning(conn *socket.Conn, message string) {
	data, _ := json.Marshal(map[string]string{"message": message})
	_ = conn.Send("gateway.warning", data)
}

// follow answers a bot that connects, then stays until it leaves.
func (s *Service) follow(request *socket.Request, bot *attachedBot, shard *shard, dropped int) {
	defer bot.detach()
	select {
	case <-shard.started:
	case <-shard.done:
	case <-bot.ctx.Done():
	case <-request.Context().Done():
		s.abandon(bot, shard)
		return
	}
	if !shard.hasStarted() {
		if bot.ctx.Err() != nil {
			request.Fail(&socket.Error{
				Code:    codeFailed,
				Message: "The connection was cancelled: the bot disconnected, or another one took its place.",
			})
			return
		}
		request.Fail(shard.failure)
		return
	}
	result, err := json.Marshal(connectResult{shard.user, shard.applicationID, shardCount, dropped})
	if err != nil {
		request.Fail(&socket.Error{Code: codeFailed, Message: err.Error()})
		return
	}
	request.Reply(result, nil)

	select {
	case <-bot.conn.Done():
	case <-bot.ctx.Done():
	case <-shard.done:
		if details, ok := shard.failure.Data.(fatal); ok {
			data, _ := json.Marshal(details)
			_ = bot.conn.Send("gateway.fatal", data)
		}
	}
}

// abandon closes a session that no bot waits for any more. An open session stays for the next bot.
func (s *Service) abandon(bot *attachedBot, shard *shard) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.bot == bot && !shard.hasStarted() {
		shard.cancel()
	}
}

func (s *Service) send(request *socket.Request) {
	var params struct {
		ShardID int `json:"shardId"`
		Command struct {
			Op   int             `json:"op"`
			Data json.RawMessage `json:"d"`
		} `json:"command"`
	}
	if err := json.Unmarshal(request.Params, &params); err != nil {
		request.Fail(&socket.Error{Code: codeInvalid, Message: "The command must be an object with `op` and `d`."})
		return
	}
	if params.ShardID != shardID {
		request.Fail(&socket.Error{
			Code:    codeInvalid,
			Message: fmt.Sprintf("Shard %d does not exist: the gateway has %d shard(s).", params.ShardID, shardCount),
		})
		return
	}
	command, failure := newCommand(params.Command.Op, params.Command.Data)
	if failure != nil {
		request.Fail(failure)
		return
	}
	command.ctx = request.Context()
	command.answer = func(failure *socket.Error) {
		if failure != nil {
			request.Fail(failure)
		} else {
			request.Reply(nil, nil)
		}
	}

	s.mu.Lock()
	accepted := s.owns(request) && s.bot.ctx.Err() == nil && s.shard.outbox.push(command)
	s.mu.Unlock()
	if !accepted {
		request.Fail(notConnected())
	}
}

// owns tells whether a request comes from the last bot that connected. A bot that was replaced must
// not act on the session of the next one.
func (s *Service) owns(request *socket.Request) bool {
	return s.bot != nil && s.bot.conn == request.Conn()
}

func (s *Service) detach(request *socket.Request) {
	s.mu.Lock()
	if s.owns(request) {
		s.bot.release()
		s.bot.detach()
	}
	s.mu.Unlock()
	request.Reply(nil, nil)
}

func (s *Service) disconnect(request *socket.Request) {
	s.mu.Lock()
	var done <-chan struct{}
	// A session without a bot can be ended by anyone: a bot that detached has closed its socket.
	if s.owns(request) || s.bot != nil && s.bot.gone() {
		s.bot.release()
		s.bot.detach()
		// The events left belong to the session that ends.
		s.account.queue = events.NewQueue()
		s.shard.cancel()
		done = s.shard.done
	}
	s.mu.Unlock()
	go func() {
		if done != nil {
			<-done
		}
		request.Reply(nil, nil)
	}()
}

// deliverTo sends events to a bot. The data goes through untouched, so that no ID loses precision.
func deliverTo(conn *socket.Conn) func(events.Event) error {
	return func(event events.Event) error {
		name, err := json.Marshal(event.Name)
		if err != nil {
			return err
		}
		body := make([]byte, 0, len(name)+len(event.Data)+len(`{"shardId":0000,"name":,"data":null}`))
		body = fmt.Appendf(body, `{"shardId":%d,"name":%s,"data":`, event.ShardID, name)
		if len(event.Data) == 0 {
			body = append(body, "null"...)
		} else {
			body = append(body, event.Data...)
		}
		return conn.Send("gateway.event", append(body, '}'))
	}
}
