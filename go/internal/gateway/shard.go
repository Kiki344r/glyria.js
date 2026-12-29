package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"time"

	"github.com/coder/websocket"

	"github.com/Kiki344r/glyria.js/go/internal/events"
	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

// Close codes of Discord that need more than a resume.
const (
	closeDecodeError          websocket.StatusCode = 4002
	closeAuthenticationFailed websocket.StatusCode = 4004
	closeInvalidSequence      websocket.StatusCode = 4007
	closeSessionTimedOut      websocket.StatusCode = 4009
	closeInvalidShard         websocket.StatusCode = 4010
	closeShardingRequired     websocket.StatusCode = 4011
	closeInvalidVersion       websocket.StatusCode = 4012
	closeInvalidIntents       websocket.StatusCode = 4013
	closeDisallowedIntents    websocket.StatusCode = 4014
)

const (
	firstDelay = time.Second
	maxDelay   = time.Minute
	// stableAfter is how long a connection must last for the next failure to be the first one.
	stableAfter = 30 * time.Second
	// maxStartFailures is the number of attempts before a bot that starts is told about the problem.
	// Once the bot has been online, there is no limit.
	maxStartFailures = 5
	// maxResumeFailures is the number of attempts, over about a minute, before a new session.
	maxResumeFailures = 7
	// warnAfterFailures is the number of attempts before an outage is worth a warning.
	warnAfterFailures = 3
)

// shard keeps one session open with Discord, through as many connections as needed.
type shard struct {
	account *account
	intents uint64
	queue   *events.Queue
	outbox  *outbox
	dialer  dialer
	warn    warner
	// solved forgets the lasting problem.
	solved func()
	// problem is the lasting one, or empty. The service protects it.
	problem string

	ctx    context.Context
	cancel context.CancelFunc
	// started is closed by the first READY, once user and applicationID are set.
	started       chan struct{}
	user          json.RawMessage
	applicationID string
	// done is closed at the end, once failure is set.
	done    chan struct{}
	failure *socket.Error

	// The fields below are only used by the goroutine of run.

	// presence is the last one sent, for the next identify.
	presence json.RawMessage
	// sessionID is empty when there is nothing to resume.
	sessionID string
	resumeURL string
	// sequence is nil until the first event of the session.
	sequence *int64
}

func newShard(account *account, options connectOptions, dialer dialer) *shard {
	ctx, cancel := context.WithCancel(context.Background())
	return &shard{
		account:  account,
		intents:  options.Intents,
		presence: options.Presence,
		queue:    account.queue,
		outbox:   newOutbox(),
		dialer:   dialer,
		ctx:      ctx,
		cancel:   cancel,
		started:  make(chan struct{}),
		done:     make(chan struct{}),
	}
}

// ended tells whether the session is closed or about to be. It cannot be used by another bot.
func (s *shard) ended() bool { return s.ctx.Err() != nil }

func (s *shard) hasStarted() bool {
	select {
	case <-s.started:
		return true
	default:
		return false
	}
}

// run waits for the end of the previous shard, so that a bot never has two sessions, then stays
// connected until the context ends or Discord refuses the bot.
func (s *shard) run(previous <-chan struct{}) {
	if previous != nil {
		<-previous
	}
	s.failure = s.stayConnected()
	s.cancel()
	s.outbox.close(notConnected())
	close(s.done)
}

func (s *shard) stayConnected() *socket.Error {
	failures, resumeFailures, warned := 0, 0, false
	// missed counts the attempts since the bot was last online.
	missed := 0
	for {
		resuming := s.sessionID != ""
		connection, err := s.connect()
		if s.ended() {
			return &socket.Error{Code: codeFailed, Message: "The session with Discord was closed."}
		}
		code := websocket.CloseStatus(err)
		if errors.Is(err, ErrUnauthorized) {
			code = closeAuthenticationFailed
		}
		ready := connection != nil && connection.ready
		rejected := code == closeDecodeError && !resuming && !ready

		switch code {
		case closeAuthenticationFailed, closeInvalidShard, closeShardingRequired,
			closeInvalidVersion, closeInvalidIntents, closeDisallowedIntents:
			return &socket.Error{
				Code:    codeFatal,
				Message: fmt.Sprintf("Discord refused the bot (close code %d).", code),
				Data:    fatal{CloseCode: int(code), ShardID: shardID},
			}
		case closeInvalidSequence, closeSessionTimedOut:
			s.forget()
		}

		if ready && time.Since(connection.readyAt) >= stableAfter {
			failures, warned = 0, false
		} else {
			failures++
		}
		if !s.hasStarted() && (rejected || failures == maxStartFailures) {
			return &socket.Error{Code: codeFailed, Message: startFailure(rejected, err)}
		}
		if ready {
			missed = 0
		} else {
			missed++
		}
		if s.hasStarted() && !warned && missed == warnAfterFailures {
			warned = true
			s.warn(fmt.Sprintf("The connection to Discord is lost, and %d attempts to restore it failed. Glyria "+
				"keeps trying. Check your network and https://discordstatus.com. Last error: %v", missed, err), true)
		}
		if rejected {
			// The presence is the only part of an identify that can become invalid.
			s.presence = nil
		}
		if resuming && !ready {
			resumeFailures++
		} else {
			resumeFailures = 0
		}
		if resumeFailures == maxResumeFailures {
			s.forget()
		}
		if sleep(s.ctx, retryDelay(failures)) != nil {
			return &socket.Error{Code: codeFailed, Message: "The session with Discord was closed."}
		}
	}
}

func startFailure(rejected bool, err error) string {
	if rejected {
		return "Discord could not read the connection options. Check the value of `presence`."
	}
	return fmt.Sprintf("Cannot connect to Discord. Check your network and https://discordstatus.com. Last error: %v", err)
}

func notConnected() *socket.Error {
	return &socket.Error{Code: codeFailed, Message: "The gateway is not connected. Call connect() first."}
}

// forget makes the next connection start a new session.
func (s *shard) forget() { s.sessionID, s.resumeURL, s.sequence = "", "", nil }

// connect opens a connection and uses it until it ends. The connection is nil when it did not open.
func (s *shard) connect() (*connection, error) {
	address := s.resumeURL
	if s.sessionID == "" {
		var err error
		if address, err = s.account.prepareIdentify(s.ctx, s.warn); err != nil {
			return nil, err
		}
	}
	conn, err := s.dialer.dial(s.ctx, address)
	if err != nil {
		return nil, err
	}
	connection := newConnection(s, conn)
	return connection, connection.run()
}

// retryDelay grows with the consecutive failures. It is random, so that all the bots do not come
// back together after an outage.
func retryDelay(failures int) time.Duration {
	if failures == 0 {
		return 0
	}
	delay := min(maxDelay, firstDelay<<min(failures-1, 10))
	return delay/2 + rand.N(delay/2)
}
