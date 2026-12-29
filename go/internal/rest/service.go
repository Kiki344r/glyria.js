// Package rest calls the Discord API for the bot: authentication, files, rate limits and retries.
//
// The TypeScript side is packages/rest.
package rest

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/http/httptrace"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

const (
	defaultBaseURL = "https://discord.com/api/v10"
	// answerTimeout starts once the request is fully sent, so that it does not limit uploads.
	answerTimeout = 30 * time.Second
	// maxFailures is how many times a request is sent again after a server or network failure.
	maxFailures       = 3
	firstFailureWait  = 500 * time.Millisecond
	shortestLimitWait = 50 * time.Millisecond
	tokenCheckTimeout = 10 * time.Second
	// webhookRefusal is how long a deleted webhook is remembered.
	webhookRefusal = time.Hour
)

const (
	codeUnauthorized        = 40001
	codeUnknownWebhook      = 10015
	codeInvalidWebhookToken = 50027
)

// Options configures a Service.
type Options struct {
	// BaseURL defaults to https://discord.com/api/v10.
	BaseURL string
	// Version is the one of Glyria.js, sent in the User-Agent.
	Version string
	// HTTPClient replaces the default one. Redirects are never followed.
	HTTPClient *http.Client
}

// Service calls the Discord API. The state of the rate limits lives as long as it does.
type Service struct {
	baseURL        string
	userAgent      string
	client         *http.Client
	invalid        invalidCounter
	ipBlockedUntil atomic.Int64
	// anonymous is the lane of the requests sent without a bot token. Discord applies their
	// global limit to the IP address.
	anonymous *lane

	mu    sync.Mutex
	lanes map[string]*lane
	// bots gives the token of each connection.
	bots map[*socket.Conn]string
}

// New creates a service.
func New(options Options) *Service {
	client := http.Client{Transport: newTransport()}
	if options.HTTPClient != nil {
		client = *options.HTTPClient
	}
	// A redirect could send the token somewhere else, and Discord does not use them.
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	baseURL := options.BaseURL
	if baseURL == "" {
		baseURL = defaultBaseURL
	}
	service := &Service{
		baseURL:   strings.TrimSuffix(baseURL, "/"),
		userAgent: fmt.Sprintf("DiscordBot (https://js.glyria.app, %s)", options.Version),
		client:    &client,
		lanes:     map[string]*lane{},
		bots:      map[*socket.Conn]string{},
	}
	service.anonymous = newLane("", &service.ipBlockedUntil)
	return service
}

func newTransport() *http.Transport {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.ResponseHeaderTimeout = answerTimeout
	// Finds out that a connection is dead, for example after the computer was asleep.
	transport.HTTP2 = &http.HTTP2Config{SendPingTimeout: 15 * time.Second, PingTimeout: 10 * time.Second}
	return transport
}

// Do sends a request and waits for its turn when a rate limit is reached. A refusal is an *Error.
func (s *Service) Do(ctx context.Context, token string, request Request) (*Response, error) {
	queued, err := s.queue(token, request)
	if err != nil {
		return nil, err
	}
	return s.finish(ctx, queued)
}

// call is a request in the queue of its lane.
type call struct {
	*prepared
	lane   *lane
	ticket *ticket
}

// queue checks a request and gives it its place. It does not block, so the order of the calls to
// queue is the order in which the requests are sent.
func (s *Service) queue(token string, request Request) (*call, error) {
	if err := checkToken(token); err != nil {
		return nil, err
	}
	checked, err := prepare(s.baseURL, s.userAgent, token, request)
	if err != nil {
		return nil, err
	}
	lane := s.anonymous
	if !checked.route.anonymous {
		lane = s.laneOf(token)
	}
	return &call{prepared: checked, lane: lane, ticket: lane.enqueue(checked.route)}, nil
}

func (s *Service) laneOf(token string) *lane {
	s.mu.Lock()
	defer s.mu.Unlock()
	found, ok := s.lanes[token]
	if !ok {
		found = newLane(token, &s.ipBlockedUntil)
		s.lanes[token] = found
	}
	return found
}

// finish sends a queued request until it has a final answer.
func (s *Service) finish(ctx context.Context, c *call) (*Response, error) {
	failures, refusals := 0, 0
	for {
		if err := c.lane.wait(ctx, c.ticket); err != nil {
			return nil, err
		}
		attempt := c.ticket.attempt
		result := s.exchange(ctx, c.prepared, func() { c.lane.written(c.ticket, attempt) })

		var again *retry
		switch {
		case ctx.Err() != nil && result.err != nil:
			c.lane.done(c.ticket, result.quota, nil)
			return nil, context.Cause(ctx)
		case result.status == http.StatusTooManyRequests && result.err == nil:
			again = s.afterLimit(c, result, refusals)
			refusals++
		case result.err != nil || result.status >= 500:
			again = afterFailure(c, result, failures)
			failures++
		}
		// Before done, which lets the next request of the queue go.
		refused := s.refusalOf(c, result)
		if c.lane.done(c.ticket, result.quota, again) {
			continue
		}
		if result.err != nil {
			return nil, failureOf(c, result)
		}
		if refused != nil {
			return nil, refused
		}
		return result.response(), nil
	}
}

// afterLimit decides what to do after a 429. Discord did not execute the request, so it is always
// sent again, unless nothing tells when.
//
// The routes of emojis have a limit per guild that their headers do not show. They need nothing
// special: a 429 stops the bucket for the time that Discord asks, whatever remains in it.
func (s *Service) afterLimit(c *call, result answer, refusals int) *retry {
	limit := readLimited(result.header, result.body)
	if !limit.known {
		return nil
	}
	// Grows if Discord keeps refusing with a wait that is too short.
	wait := max(limit.wait, shortestLimitWait<<min(refusals, 7))
	switch limit.scope {
	case scopeIP:
		s.blockIP(wait)
		return &retry{}
	case scopeGlobal:
		return &retry{after: wait, global: !c.route.exempt}
	default:
		return &retry{after: wait}
	}
}

// afterFailure decides whether to send again a request that Discord could not process.
//
// If the connection was never opened, Discord received nothing: any request can be repeated.
// Otherwise it may have been executed, even with a 502 or 504, which come from what stands in
// front of Discord. Only the requests that have the same effect when repeated are sent again, and
// those that change something only if no more recent one of the same bucket was sent.
func afterFailure(c *call, result answer, failures int) *retry {
	if failures >= maxFailures || (result.sent && !c.repeatable) {
		return nil
	}
	return &retry{
		after:    firstFailureWait << failures,
		ifLatest: result.sent && c.method != http.MethodGet,
	}
}

func failureOf(c *call, result answer) error {
	if result.sent && c.method != http.MethodGet {
		return fmt.Errorf("the connection with Discord failed before its answer, so the request may have succeeded: %w", result.err)
	}
	return fmt.Errorf("cannot reach Discord: %w", result.err)
}

// refusalOf returns the error of an answer that has one, and remembers what must not be tried again.
func (s *Service) refusalOf(c *call, result answer) *Error {
	// 304 means that nothing had to change.
	if result.err != nil || result.status == http.StatusNotModified || (result.status >= 200 && result.status < 300) {
		return nil
	}
	refused := &Error{Status: result.status, Body: result.body}
	switch code := result.code(); {
	case result.status == http.StatusUnauthorized && !c.route.anonymous:
		if dead := s.checkToken(c.lane, code); dead != nil {
			return dead
		}
	case c.route.webhook == "":
	case result.status == http.StatusNotFound && code == codeUnknownWebhook,
		result.status == http.StatusUnauthorized && code == codeInvalidWebhookToken:
		// Other 404 are about a message or a thread: the webhook still works.
		// The webhook of an interaction only exists once the bot answered it, so it can work a
		// moment later. It is never blocked: it disappears after 15 minutes anyway.
		if !c.route.interaction {
			c.lane.refuseWebhook(c.route.webhook, refused, webhookRefusal)
		}
	}
	return refused
}

// checkToken finds out whether a 401 means that the token is dead, and stops using it if so.
//
// Some endpoints answer 401 to a valid bot token, because they need the token of a user. Asking
// for the current user, which every valid token can do, avoids stopping the whole bot for them.
func (s *Service) checkToken(l *lane, code int) *Error {
	if (code != 0 && code != codeUnauthorized) || !l.mustCheckToken() {
		return nil
	}
	request, err := prepare(s.baseURL, s.userAgent, l.token, Request{Method: http.MethodGet, Path: "/users/@me"})
	if err != nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), tokenCheckTimeout)
	defer cancel()
	if result := s.exchange(ctx, request, func() {}); result.err != nil || result.status != http.StatusUnauthorized {
		return nil
	}
	dead := &Error{
		Status: http.StatusUnauthorized,
		Body:   []byte(`{"message":"Discord does not accept the bot token, so Glyria stopped using it. Copy the token again from the Developer Portal and restart the bot","code":0}`),
	}
	l.kill(dead)
	return dead
}

// blockIP stops every request, whatever the token.
func (s *Service) blockIP(wait time.Duration) {
	now := time.Now()
	until := now.Add(wait).UnixNano()
	for {
		previous := s.ipBlockedUntil.Load()
		if previous >= until {
			return
		}
		if !s.ipBlockedUntil.CompareAndSwap(previous, until) {
			continue
		}
		if previous <= now.UnixNano() {
			s.warn(fmt.Sprintf("Discord blocked this IP address for %s, usually after too many refused requests (status 401, 403 or 429). Requests wait until then.", wait.Round(time.Second)))
		}
		return
	}
}

// answer is the result of one HTTP exchange.
type answer struct {
	status int
	header http.Header
	body   []byte
	quota  quota
	// err is a network failure. The other fields can then be empty.
	err error
	// sent is false when Discord certainly received nothing.
	sent bool
}

// exchange sends a request once. written is called when Discord has all of it.
func (s *Service) exchange(ctx context.Context, p *prepared, written func()) answer {
	var sent atomic.Bool
	trace := &httptrace.ClientTrace{
		GotConn:      func(httptrace.GotConnInfo) { sent.Store(true) },
		WroteRequest: func(httptrace.WroteRequestInfo) { written() },
	}
	request, err := http.NewRequestWithContext(httptrace.WithClientTrace(ctx, trace), p.method, p.url, nil)
	if err != nil {
		return answer{err: withoutURL(err)}
	}
	request.Header = p.header.Clone()
	request.Body, request.ContentLength = p.openBody()
	request.GetBody = func() (io.ReadCloser, error) {
		body, _ := p.openBody()
		return body, nil
	}
	response, err := s.client.Do(request)
	if err != nil {
		return answer{err: withoutURL(err), sent: sent.Load()}
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	result := answer{
		status: response.StatusCode, header: response.Header, body: body,
		quota: readQuota(response.StatusCode, response.Header),
		err:   err, sent: true,
	}
	s.countInvalid(result)
	return result
}

func (s *Service) countInvalid(result answer) {
	switch result.status {
	case http.StatusUnauthorized, http.StatusForbidden:
	case http.StatusTooManyRequests:
		if readLimited(result.header, result.body).scope == scopeShared {
			return
		}
	default:
		return
	}
	if message := s.invalid.add(time.Now()); message != "" {
		s.warn(message)
	}
}

func (a answer) response() *Response {
	mediaType, _, _ := mime.ParseMediaType(a.header.Get("Content-Type"))
	switch {
	case len(a.body) == 0:
		return &Response{}
	case mediaType == "application/json" && json.Valid(a.body):
		return &Response{JSON: a.body}
	default:
		return &Response{Binary: a.body}
	}
}

// code reads the error code of Discord. Zero is its general error, and stands for no code too.
func (a answer) code() int {
	var details struct {
		Code int `json:"code"`
	}
	_ = json.Unmarshal(a.body, &details)
	return details.Code
}
