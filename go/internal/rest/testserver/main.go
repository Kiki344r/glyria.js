// Command testserver is a fake Discord behind the REST service, for the tests of packages/rest.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"

	"github.com/Kiki344r/glyria.js/go/internal/rest"
	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

func main() {
	listener, err := socket.Listen(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	discord := httptest.NewServer(fakeDiscord())
	server := socket.NewServer("test")
	rest.New(rest.Options{BaseURL: discord.URL, Version: "test"}).Register(server)
	fmt.Println("ready")
	if err := server.Serve(context.Background(), listener); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func fakeDiscord() http.Handler {
	var waiting, blocked atomic.Int32
	mux := http.NewServeMux()
	// Describes the request it received.
	mux.HandleFunc("/echo/", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		// The boundary of a form is random.
		contentType, boundary, _ := strings.Cut(r.Header.Get("Content-Type"), "; boundary=")
		text := string(body)
		if boundary != "" {
			text = strings.ReplaceAll(text, boundary, "boundary")
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"request":       r.Method + " " + r.RequestURI,
			"authorization": r.Header.Get("Authorization"),
			"reason":        r.Header.Get("X-Audit-Log-Reason"),
			"contentType":   contentType,
			"body":          text,
		})
	})
	mux.HandleFunc("/empty", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("/csv", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/csv")
		_, _ = io.WriteString(w, "user_id\n1")
	})
	mux.HandleFunc("/webhooks/1/secret", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = io.WriteString(w, `{"code":50035,"message":"Invalid Form Body","errors":{"content":{"_errors":[{"code":"BASE_TYPE_REQUIRED","message":"This field is required"}]}}}`)
	})
	mux.HandleFunc("/proxy-error", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = io.WriteString(w, "<html>")
	})
	// Never answers, and counts the bots that still wait.
	mux.HandleFunc("/wait", func(_ http.ResponseWriter, r *http.Request) {
		waiting.Add(1)
		defer waiting.Add(-1)
		<-r.Context().Done()
	})
	mux.HandleFunc("/waiting", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, waiting.Load())
	})
	// Refuses the first request like Cloudflare does.
	mux.HandleFunc("/blocked", func(w http.ResponseWriter, _ *http.Request) {
		if blocked.Add(1) == 1 {
			w.Header().Set("Retry-After", "0.1")
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	return mux
}
