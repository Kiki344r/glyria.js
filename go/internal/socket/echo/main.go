// Command echo is the server used by the tests of packages/socket.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"sync/atomic"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

func main() {
	listener, err := socket.Listen(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	var cancelled atomic.Int32
	server := socket.NewServer("test")
	server.Handle("echo", func(r *socket.Request) { r.Reply(r.Params, r.Binary) })
	server.Handle("fail", func(r *socket.Request) {
		r.Fail(&socket.Error{Code: "refused", Message: "No.", Data: map[string]int{"status": 403}})
	})
	server.Handle("wait", func(r *socket.Request) {
		context.AfterFunc(r.Context(), func() { cancelled.Add(1) })
	})
	server.Handle("cancelled", func(r *socket.Request) {
		r.Reply(fmt.Append(nil, cancelled.Load()), nil)
	})
	server.Handle("events", func(r *socket.Request) {
		var count int
		_ = json.Unmarshal(r.Params, &count)
		go func() {
			for i := range count {
				_ = r.Conn().Send("COUNT", fmt.Append(nil, i))
			}
			r.Reply(nil, nil)
		}()
	})
	server.Handle("exit", func(*socket.Request) { os.Exit(0) })
	fmt.Println("ready")
	if err := server.Serve(context.Background(), listener); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
