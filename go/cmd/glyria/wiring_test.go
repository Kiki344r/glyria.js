package main

import (
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Kiki344r/glyria.js/go/internal/gateway"
	"github.com/Kiki344r/glyria.js/go/internal/rest"
)

type transport func(*http.Request) (*http.Response, error)

func (t transport) RoundTrip(request *http.Request) (*http.Response, error) { return t(request) }

func discord(status int, body string) *rest.Service {
	return rest.New(rest.Options{HTTPClient: &http.Client{Transport: transport(
		func(request *http.Request) (*http.Response, error) {
			return &http.Response{
				StatusCode: status,
				Header:     http.Header{"Content-Type": {"application/json"}},
				Body:       io.NopCloser(strings.NewReader(body)),
				Request:    request,
			}, nil
		},
	)}})
}

func TestGatewayBot(t *testing.T) {
	answer, err := gatewayBot(discord(200, `{"shards":1}`))(t.Context(), "token")
	if err != nil || string(answer) != `{"shards":1}` {
		t.Fatalf("got %s, %v", answer, err)
	}
	_, err = gatewayBot(discord(401, `{"code":0}`))(t.Context(), "token")
	if !errors.Is(err, gateway.ErrUnauthorized) {
		t.Fatalf("got %v", err)
	}
	_, err = gatewayBot(discord(403, `{"code":50001}`))(t.Context(), "token")
	if refused := (*rest.Error)(nil); !errors.As(err, &refused) || refused.Status != 403 {
		t.Fatalf("got %v", err)
	}
}

func TestAPIURL(t *testing.T) {
	for _, value := range []string{"", "http://127.0.0.1:8080", "http://[::1]:8080/api"} {
		if got, err := apiURL(value); err != nil || got != value {
			t.Errorf("%q: got %q, %v", value, got, err)
		}
	}
	for _, value := range []string{
		"https://example.com", "http://example.com", "http://localhost:80", "http://127.0.0.1.example.com",
		"http://127.0.0.1@example.com", "http://user@127.0.0.1", "http://192.168.1.2", "127.0.0.1:80", "http://",
	} {
		if got, err := apiURL(value); err == nil {
			t.Errorf("%q was accepted as %q", value, got)
		}
	}
}
