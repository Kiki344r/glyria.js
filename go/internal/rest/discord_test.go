package rest

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"sync"
	"testing"
	"testing/synctest"
	"time"
)

const testToken = "MTIz.abc.def" // the bot ID is 123

// pipeListener is a network in memory. Real sockets would stop the fake clock of synctest.
type pipeListener struct {
	conns  chan net.Conn
	closed chan struct{}
	once   sync.Once
}

func newPipeListener() *pipeListener {
	return &pipeListener{conns: make(chan net.Conn), closed: make(chan struct{})}
}

func (l *pipeListener) Accept() (net.Conn, error) {
	select {
	case conn := <-l.conns:
		return conn, nil
	case <-l.closed:
		return nil, net.ErrClosed
	}
}
func (l *pipeListener) Close() error   { l.once.Do(func() { close(l.closed) }); return nil }
func (l *pipeListener) Addr() net.Addr { return &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1), Port: 1} }

func (l *pipeListener) dial(context.Context, string, string) (net.Conn, error) {
	client, server := net.Pipe()
	select {
	case l.conns <- server:
		return client, nil
	case <-l.closed:
		return nil, errors.New("refused")
	}
}

// received is a request seen by the fake Discord.
type received struct {
	*http.Request
	body []byte
	at   time.Duration
}

// discord is a fake Discord. The clock starts at zero with each test.
type discord struct {
	*Service
	t        *testing.T
	start    time.Time
	mu       sync.Mutex
	requests []received
}

// withDiscord runs a test with fake time. answer gets the number of the request, from 1.
func withDiscord(t *testing.T, answer func(w http.ResponseWriter, r received, n int), test func(d *discord)) {
	t.Helper()
	synctest.Test(t, func(t *testing.T) {
		d := &discord{t: t, start: time.Now()}
		listener := newPipeListener()
		server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			body, _ := io.ReadAll(r.Body)
			d.mu.Lock()
			seen := received{r, body, time.Since(d.start)}
			d.requests = append(d.requests, seen)
			n := len(d.requests)
			d.mu.Unlock()
			answer(w, seen, n)
		}))
		_ = server.Listener.Close()
		server.Listener = listener
		server.Start()
		transport := &http.Transport{DialContext: listener.dial, MaxIdleConnsPerHost: 100}
		d.Service = New(Options{
			BaseURL: "http://discord.test/api/v10", Version: "1.2.3",
			HTTPClient: &http.Client{Transport: transport},
		})
		defer server.Close()
		defer transport.CloseIdleConnections()
		test(d)
	})
}

func (d *discord) do(method, path string) (*Response, error) {
	return d.Do(d.t.Context(), testToken, Request{Method: method, Path: path})
}

func (d *discord) mustDo(method, path string) {
	d.t.Helper()
	if _, err := d.do(method, path); err != nil {
		d.t.Errorf("%s %s: %v", method, path, err)
	}
}

// send queues requests in order, and returns a function that waits for their results.
func (d *discord) send(method string, paths ...string) (wait func() []error) {
	d.t.Helper()
	results := make([]error, len(paths))
	var group sync.WaitGroup
	for i, path := range paths {
		queued, err := d.queue(testToken, Request{Method: method, Path: path})
		if err != nil {
			d.t.Fatal(err)
		}
		group.Go(func() { _, results[i] = d.finish(d.t.Context(), queued) })
	}
	return func() []error { group.Wait(); return results }
}

func (d *discord) allowed(wait func() []error) {
	d.t.Helper()
	for i, err := range wait() {
		if err != nil {
			d.t.Errorf("request %d: %v", i, err)
		}
	}
}

func (d *discord) seen() []received {
	d.mu.Lock()
	defer d.mu.Unlock()
	return slices.Clone(d.requests)
}

func (d *discord) expectCount(want int) {
	d.t.Helper()
	if got := len(d.seen()); got != want {
		d.t.Fatalf("Discord received %d requests, want %d", got, want)
	}
}

// expectTimes checks when each request arrived.
func (d *discord) expectTimes(want ...time.Duration) {
	d.t.Helper()
	var got []time.Duration
	for _, r := range d.seen() {
		got = append(got, r.at)
	}
	if !slices.Equal(got, want) {
		d.t.Fatalf("requests arrived at %v, want %v", got, want)
	}
}

func (d *discord) elapsed() time.Duration { return time.Since(d.start) }

func expectStatus(t *testing.T, err error, status int) {
	t.Helper()
	var refused *Error
	if !errors.As(err, &refused) || refused.Status != status {
		t.Fatalf("got %v, want status %d", err, status)
	}
}

func limits(w http.ResponseWriter, bucket string, limit, remaining int, resetAfter float64) {
	header := w.Header()
	header.Set("X-RateLimit-Bucket", bucket)
	header.Set("X-RateLimit-Limit", strconv.Itoa(limit))
	header.Set("X-RateLimit-Remaining", strconv.Itoa(remaining))
	header.Set("X-RateLimit-Reset", "1") // wrong on purpose: clocks differ
	header.Set("X-RateLimit-Reset-After", strconv.FormatFloat(resetAfter, 'f', 3, 64))
}

func reply(w http.ResponseWriter, status int, body string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, body)
}

func replyLimited(w http.ResponseWriter, scope string, retryAfter float64) {
	w.Header().Set("Retry-After", strconv.Itoa(int(retryAfter)+1))
	w.Header().Set("X-RateLimit-Scope", scope)
	reply(w, 429, fmt.Sprintf(`{"message":"You are being rate limited.","retry_after":%v,"global":%t}`, retryAfter, scope == "global"))
}

func noContent(w http.ResponseWriter, _ received, _ int) { w.WriteHeader(204) }
