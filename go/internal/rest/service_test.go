package rest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

func TestRequestIsComplete(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, _ int) { reply(w, 200, `{"id":"18446744073709551615"}`) }
	withDiscord(t, answer, func(d *discord) {
		response, err := d.Do(d.t.Context(), testToken, Request{
			Method: "PATCH", Path: "/guilds/1/members/@me",
			Query:  url.Values{"id": {"1", "2"}, "with": {"true"}},
			Body:   json.RawMessage(`{"nick":"é"}`),
			Reason: "Été & spam 100%",
		})
		if err != nil || string(response.JSON) != `{"id":"18446744073709551615"}` {
			t.Fatal(response, err)
		}
		r := d.seen()[0]
		if got := r.Method + " " + r.RequestURI; got != "PATCH /api/v10/guilds/1/members/@me?id=1&id=2&with=true" {
			t.Error(got)
		}
		for name, want := range map[string]string{
			"User-Agent":         "DiscordBot (https://js.glyria.app, 1.2.3)",
			"Authorization":      "Bot " + testToken,
			"Content-Type":       "application/json",
			"X-Audit-Log-Reason": "%C3%89t%C3%A9%20&%20spam%20100%25",
		} {
			if got := r.Header.Get(name); got != want {
				t.Errorf("%s: got %q, want %q", name, got, want)
			}
		}
		if string(r.body) != `{"nick":"é"}` {
			t.Errorf("body %s", r.body)
		}
	})
}

func TestFiles(t *testing.T) {
	withDiscord(t, noContent, func(d *discord) {
		_, err := d.Do(d.t.Context(), testToken, Request{
			Method: "POST", Path: "/channels/1/messages", Body: json.RawMessage(`{"content":"hi"}`),
			Files: []File{
				{Name: "a\"\r\nb.png", ContentType: "image/png", Data: []byte("png")},
				{Name: "c.txt", Data: nil},
				{Name: "d.csv", Field: "target_users_file", Data: []byte("csv")},
			},
		})
		if err != nil {
			t.Fatal(err)
		}
		r := d.seen()[0]
		if r.ContentLength != int64(len(r.body)) {
			t.Errorf("content length %d, body %d", r.ContentLength, len(r.body))
		}
		_, params, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		form := multipart.NewReader(strings.NewReader(string(r.body)), params["boundary"])
		var got []string
		for {
			part, err := form.NextPart()
			if err == io.EOF {
				break
			}
			if err != nil {
				t.Fatal(err)
			}
			content, _ := io.ReadAll(part)
			got = append(got, fmt.Sprintf("%s|%s|%s|%s", part.FormName(), part.FileName(), part.Header.Get("Content-Type"), content))
		}
		want := []string{
			`payload_json||application/json|{"content":"hi"}`,
			`files[0]|a"%0D%0Ab.png|image/png|png`,
			`files[1]|c.txt|application/octet-stream|`,
			`target_users_file|d.csv|application/octet-stream|csv`,
		}
		if fmt.Sprint(got) != fmt.Sprint(want) {
			t.Errorf("got %q", got)
		}
	})
}

func TestAnswersWithoutJSON(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, n int) {
		switch n {
		case 1:
			w.WriteHeader(204)
		case 2:
			w.Header().Set("Content-Type", "text/csv")
			_, _ = io.WriteString(w, "user_id\n1")
		case 3:
			w.WriteHeader(304)
		case 4:
			reply(w, 200, `{broken`)
		}
	}
	withDiscord(t, answer, func(d *discord) {
		for i, want := range []string{"", "user_id\n1", "", "{broken"} {
			response, err := d.do("GET", "/invites/abc/target-users")
			if err != nil || response.JSON != nil || string(response.Binary) != want {
				t.Errorf("answer %d: %+v, %v", i, response, err)
			}
		}
	})
}

func TestRefusalKeepsTheDetails(t *testing.T) {
	const body = `{"code":50035,"message":"Invalid Form Body","errors":{"nick":{"_errors":[]}}}`
	answer := func(w http.ResponseWriter, _ received, _ int) { reply(w, 400, body) }
	withDiscord(t, answer, func(d *discord) {
		_, err := d.do("PATCH", "/guilds/1")
		expectStatus(t, err, 400)
		var refused *Error
		if errors.As(err, &refused); string(refused.Body) != body {
			t.Errorf("body %s", refused.Body)
		}
		d.expectCount(1)
	})
}

func TestInvalidRequestsAreNotSent(t *testing.T) {
	withDiscord(t, noContent, func(d *discord) {
		for _, path := range []string{
			"", "channels/1", "https://evil.test/", "//evil.test/x", "/", "/channels//messages", "/channels/",
			"/../v6/users", "/channels/..", "/%2e%2E/x", "/a/..%2F..%2Fx", `/a/..%5C..`, "/./x", "/x?a=1", "/x#a",
			"/100%", "/a\r\nHost: x", "/%00",
		} {
			if _, err := d.do("GET", path); err == nil {
				t.Errorf("path %q was accepted", path)
			}
		}
		for name, request := range map[string]Request{
			"method":       {Method: "TRACE", Path: "/x"},
			"reason":       {Method: "GET", Path: "/x", Reason: strings.Repeat("é", 513)},
			"file name":    {Method: "POST", Path: "/x", Files: []File{{}}},
			"content type": {Method: "POST", Path: "/x", Files: []File{{Name: "a", ContentType: "a\r\nb: c"}}},
		} {
			if _, err := d.Do(d.t.Context(), testToken, request); err == nil {
				t.Errorf("invalid %s was accepted", name)
			}
		}
		for _, token := range []string{"", "Bot x", "a b", "a\nb"} {
			_, err := d.Do(d.t.Context(), token, Request{Method: "GET", Path: "/x"})
			if err == nil || (token != "" && token != "Bot x" && strings.Contains(err.Error(), token)) {
				t.Errorf("token %q: %v", token, err)
			}
		}
		d.expectCount(0)
	})
}

func TestPathValuesAreEncoded(t *testing.T) {
	withDiscord(t, noContent, func(d *discord) {
		for path, want := range map[string]string{
			"/channels/1/messages/2/reactions/🔥/@me":            "/channels/1/messages/2/reactions/%F0%9F%94%A5/@me",
			"/channels/1/messages/2/reactions/%F0%9F%94%A5/@me": "/channels/1/messages/2/reactions/%F0%9F%94%A5/@me",
			"/channels/1/messages/2/reactions/a:1/@me":          "/channels/1/messages/2/reactions/a:1/@me",
			"/guilds/1/a%2Fb": "/guilds/1/a%2Fb",
		} {
			d.mustDo("PUT", path)
			requests := d.seen()
			if got := requests[len(requests)-1].RequestURI; got != "/api/v10"+want {
				t.Errorf("%s became %s", path, got)
			}
		}
	})
}

func TestRedirectsAreNotFollowed(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, _ int) {
		w.Header().Set("Location", "http://evil.test/")
		w.WriteHeader(302)
	}
	withDiscord(t, answer, func(d *discord) {
		_, err := d.do("GET", "/users/@me")
		expectStatus(t, err, 302)
		d.expectCount(1)
	})
}

func TestTokenIsOnlySentWhenNeeded(t *testing.T) {
	withDiscord(t, noContent, func(d *discord) {
		for path, authorized := range map[string]bool{
			"/webhooks/9":                             true,
			"/webhooks/9/secret":                      false,
			"/webhooks/9/secret/messages/1":           false,
			"/interactions/9/secret/callback":         false,
			"/channels/9/webhooks":                    true,
			"/webhooks/123/secret/messages/@original": false,
		} {
			d.mustDo("POST", path)
			requests := d.seen()
			if got := requests[len(requests)-1].Header.Get("Authorization") != ""; got != authorized {
				t.Errorf("%s: authorized %t", path, got)
			}
		}
	})
}

func TestDeadTokenStopsRequests(t *testing.T) {
	answer := func(w http.ResponseWriter, r received, _ int) {
		if r.Header.Get("Authorization") == "" {
			w.WriteHeader(204)
			return
		}
		time.Sleep(time.Second)
		reply(w, 401, `{"message":"401: Unauthorized","code":0}`)
	}
	withDiscord(t, answer, func(d *discord) {
		// The first is sent, the second waits behind it.
		for _, err := range d.send("GET", "/channels/1", "/channels/1")() {
			expectStatus(t, err, 401)
		}
		d.expectCount(2) // the first request and GET /users/@me
		_, err := d.do("GET", "/guilds/1")
		expectStatus(t, err, 401)
		if !strings.Contains(err.Error(), "Developer Portal") {
			t.Error(err)
		}
		d.expectCount(2)
		d.mustDo("POST", "/webhooks/9/secret")
		d.laneOf(testToken).connect(50)
		_, err = d.do("GET", "/guilds/1")
		expectStatus(t, err, 401)
		d.expectCount(5)
	})
}

func TestUnauthorizedEndpointKeepsAValidToken(t *testing.T) {
	answer := func(w http.ResponseWriter, r received, _ int) {
		if strings.HasSuffix(r.URL.Path, "/oauth2/@me") {
			reply(w, 401, `{"message":"401: Unauthorized","code":0}`)
			return
		}
		reply(w, 200, `{}`)
	}
	withDiscord(t, answer, func(d *discord) {
		for range 3 {
			_, err := d.do("GET", "/oauth2/@me")
			expectStatus(t, err, 401)
		}
		d.mustDo("GET", "/guilds/1")
		d.expectCount(5) // the token is checked only once
	})
}

func TestDeletedWebhookIsNotCalledAgain(t *testing.T) {
	answer := func(w http.ResponseWriter, r received, _ int) {
		switch {
		case strings.Contains(r.URL.Path, "/messages/"):
			reply(w, 404, `{"message":"Unknown Message","code":10008}`)
		case strings.Contains(r.URL.Path, "/webhooks/8/"):
			w.WriteHeader(204)
		case strings.Contains(r.URL.Path, "/webhooks/7/"):
			reply(w, 401, `{"message":"Invalid Webhook Token","code":50027}`)
		default:
			time.Sleep(time.Second)
			reply(w, 404, `{"message":"Unknown Webhook","code":10015}`)
		}
	}
	withDiscord(t, answer, func(d *discord) {
		_, err := d.do("PATCH", "/webhooks/9/a/messages/1")
		expectStatus(t, err, 404) // the webhook still exists
		for _, err := range d.send("POST", "/webhooks/9/a", "/webhooks/9/a")() {
			expectStatus(t, err, 404)
		}
		d.expectCount(2)
		_, err = d.do("PATCH", "/webhooks/9/a/messages/1")
		expectStatus(t, err, 404)
		d.expectCount(2)
		d.mustDo("POST", "/webhooks/8/a")
		for range 2 {
			_, err = d.do("POST", "/webhooks/7/a")
			expectStatus(t, err, 401)
		}
		d.expectCount(4)
	})
}

func TestInteractionWebhookWorksAfterItsAnswer(t *testing.T) {
	answered := false
	answer := func(w http.ResponseWriter, r received, _ int) {
		if strings.HasSuffix(r.URL.Path, "/callback") {
			answered = true
		} else if !answered {
			reply(w, 404, `{"message":"Unknown Webhook","code":10015}`)
			return
		}
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		const edit = "/webhooks/123/tok/messages/@original"
		_, err := d.do("PATCH", edit)
		expectStatus(t, err, 404)
		d.mustDo("POST", "/interactions/5/tok/callback")
		d.mustDo("PATCH", edit)
	})
}

func TestServerFailures(t *testing.T) {
	const nonce = `{"nonce":"1","enforce_nonce":true}`
	for name, test := range map[string]struct {
		request Request
		sent    int
	}{
		"GET":              {Request{Method: "GET", Path: "/channels/1"}, 4},
		"PUT":              {Request{Method: "PUT", Path: "/channels/1/pins/1"}, 4},
		"DELETE":           {Request{Method: "DELETE", Path: "/channels/1"}, 4},
		"PATCH":            {Request{Method: "PATCH", Path: "/channels/1"}, 4},
		"PATCH with files": {Request{Method: "PATCH", Path: "/channels/1", Files: []File{{Name: "a"}}}, 1},
		"POST":             {Request{Method: "POST", Path: "/channels/1/messages", Body: json.RawMessage(`{"nonce":"1"}`)}, 1},
		"POST with nonce":  {Request{Method: "POST", Path: "/channels/1/messages", Body: json.RawMessage(nonce)}, 4},
	} {
		t.Run(name, func(t *testing.T) {
			answer := func(w http.ResponseWriter, _ received, _ int) { w.WriteHeader(502) }
			withDiscord(t, answer, func(d *discord) {
				_, err := d.Do(d.t.Context(), testToken, test.request)
				expectStatus(t, err, 502)
				want := []time.Duration{0, 500 * time.Millisecond, 1500 * time.Millisecond, 3500 * time.Millisecond}
				d.expectTimes(want[:test.sent]...)
			})
		})
	}
}

func TestOldEditIsNotRepeatedAfterANewOne(t *testing.T) {
	answer := func(w http.ResponseWriter, r received, n int) {
		limits(w, "edit", 5, 5-n, 10)
		if n == 2 {
			time.Sleep(time.Second)
			w.WriteHeader(502)
			return
		}
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		d.mustDo("PATCH", "/channels/1/messages/1")
		errs := d.send("PATCH", "/channels/1/messages/2", "/channels/1/messages/2")()
		if errs[1] != nil {
			t.Error(errs[1])
		}
		expectStatus(t, errs[0], 502)
		d.expectCount(3)
	})
}

func TestNetworkFailures(t *testing.T) {
	cut := func(w http.ResponseWriter, _ received, n int) {
		if n == 1 {
			panic(http.ErrAbortHandler)
		}
		w.WriteHeader(204)
	}
	withDiscord(t, cut, func(d *discord) {
		d.mustDo("PATCH", "/channels/1")
		d.expectCount(2)
	})
	withDiscord(t, cut, func(d *discord) {
		_, err := d.do("POST", "/webhooks/9/secret")
		if err == nil || !strings.Contains(err.Error(), "may have succeeded") || strings.Contains(err.Error(), "secret") {
			t.Error(err)
		}
		d.expectCount(1)
	})
	withDiscord(t, noContent, func(d *discord) {
		// Nothing was sent when the connection cannot open, so even a POST is repeated.
		working := d.client.Transport.(*http.Transport).DialContext
		failures := 0
		d.client.Transport.(*http.Transport).DialContext = nil
		transport := d.client.Transport.(*http.Transport).Clone()
		transport.DialContext = working
		d.client.Transport = roundTripper(func(r *http.Request) (*http.Response, error) {
			if failures++; failures < 3 {
				return nil, errors.New("no network")
			}
			return transport.RoundTrip(r)
		})
		defer transport.CloseIdleConnections()
		d.mustDo("POST", "/channels/1/messages")
		d.expectTimes(1500 * time.Millisecond)
	})
}

type roundTripper func(*http.Request) (*http.Response, error)

func (f roundTripper) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestCancel(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, _ int) {
		limits(w, "a", 1, 0, 60)
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		d.mustDo("GET", "/channels/1")
		ctx, cancel := context.WithTimeout(d.t.Context(), time.Second)
		defer cancel()
		_, err := d.Do(ctx, testToken, Request{Method: "GET", Path: "/channels/1"})
		if !errors.Is(err, context.DeadlineExceeded) || d.elapsed() != time.Second {
			t.Error(err, d.elapsed())
		}
		d.mustDo("GET", "/channels/1")
		d.expectTimes(0, time.Minute)
	})
	slow := func(w http.ResponseWriter, r received, n int) {
		if n == 1 {
			<-r.Context().Done()
		}
		w.WriteHeader(204)
	}
	withDiscord(t, slow, func(d *discord) {
		ctx, cancel := context.WithCancel(d.t.Context())
		go func() { time.Sleep(time.Second); cancel() }()
		_, err := d.Do(ctx, testToken, Request{Method: "GET", Path: "/channels/1"})
		if !errors.Is(err, context.Canceled) {
			t.Error(err)
		}
		synctest.Wait()
		d.mustDo("GET", "/channels/1")
	})
}

func TestInvalidRequestWarnings(t *testing.T) {
	var counter invalidCounter
	start := time.Now()
	warnings := 0
	for range 7_500 {
		if counter.add(start) != "" {
			warnings++
		}
	}
	if warnings != 3 {
		t.Errorf("%d warnings, want one at 5,000, 6,000 and 7,000", warnings)
	}
	for i := range 4_999 {
		if message := counter.add(start.Add(invalidPeriod + invalidSlot)); message != "" {
			t.Fatalf("old requests still count after %d: %s", i, message)
		}
	}
	if counter.add(start.Add(invalidPeriod+invalidSlot)) == "" {
		t.Error("no warning the second time")
	}
}

func TestSharedLimitsAreNotInvalidRequests(t *testing.T) {
	for scope, want := range map[string]int{"user": 1, "global": 1, "shared": 0} {
		answer := func(w http.ResponseWriter, _ received, n int) {
			if n == 1 {
				replyLimited(w, scope, 1)
				return
			}
			w.WriteHeader(204)
		}
		withDiscord(t, answer, func(d *discord) {
			d.mustDo("GET", "/channels/1")
			total := 0
			for _, count := range d.invalid.slots {
				total += count
			}
			if total != want {
				t.Errorf("%s: %d invalid requests, want %d", scope, total, want)
			}
		})
	}
}
