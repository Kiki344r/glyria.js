// Command glyria runs the gateway and REST modules of a bot project. The bot starts it, and talks to
// it through a local socket. It outlives the bot, and stops by itself once no bot comes back.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

// version is the one of the npm packages, set by scripts/build-native.ts.
var version = "dev"

const (
	// idleTimeout is how long the process waits for a bot, such as during a restart.
	idleTimeout = time.Minute
	// closeTimeout is how long closing the Discord sessions may take.
	closeTimeout = 10 * time.Second
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	path := flag.String("socket", "", "path of the Unix socket, or name of the Windows pipe")
	keyFile := flag.String("key", "", "file of the key that the bot and this process share")
	flag.Parse()
	if *path == "" || *keyFile == "" {
		return errors.New("usage: glyria --socket <path> --key <file>")
	}
	baseURL, err := apiURL(os.Getenv("GLYRIA_API_URL"))
	if err != nil {
		return err
	}
	// The bot closes our output when it leaves: writing to it must fail, not kill the process.
	signal.Ignore(syscall.SIGPIPE)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	// Cancelling this one instead of calling stop keeps the signals handled while closing.
	ctx, exit := context.WithCancel(ctx)
	defer exit()

	listener, err := socket.Listen(*path)
	if err != nil {
		return err
	}
	server := socket.NewServer(version)
	server.IdleTimeout = idleTimeout
	server.RequireKey(*path, *keyFile)
	closeModules := register(server, baseURL)
	shutdown := func() {
		ctx, cancel := context.WithTimeout(context.Background(), closeTimeout)
		defer cancel()
		closeModules(ctx)
	}
	defer shutdown()
	server.Handle("process.stop", func(request *socket.Request) {
		// Answered once the sessions are closed, so that the bot knows that it is offline.
		go func() {
			shutdown()
			request.Reply(nil, nil)
			exit()
		}()
	})

	fmt.Println("ready")
	return server.Serve(ctx, listener)
}
