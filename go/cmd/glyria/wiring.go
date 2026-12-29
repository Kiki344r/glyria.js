package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/url"

	"github.com/Kiki344r/glyria.js/go/internal/gateway"
	"github.com/Kiki344r/glyria.js/go/internal/rest"
	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

// register adds the methods of the modules to the server, and returns what closes their sessions.
func register(server *socket.Server, baseURL string) (closeModules func(context.Context)) {
	api := rest.New(rest.Options{Version: version, BaseURL: baseURL})
	api.Register(server)
	discord := gateway.New(gateway.Options{Version: version, GatewayBot: gatewayBot(api)})
	discord.Register(server)
	return discord.Close
}

// gatewayBot calls GET /gateway/bot through the REST module, so that it follows its rate limits.
func gatewayBot(api *rest.Service) func(context.Context, string) (json.RawMessage, error) {
	return func(ctx context.Context, token string) (json.RawMessage, error) {
		response, err := api.Do(ctx, token, rest.Request{Method: http.MethodGet, Path: "/gateway/bot"})
		var refused *rest.Error
		if errors.As(err, &refused) && refused.Status == http.StatusUnauthorized {
			return nil, gateway.ErrUnauthorized
		}
		if err != nil {
			return nil, err
		}
		return response.JSON, nil
	}
}

// apiURL reads the address of a fake Discord, for tests. The token of the bot is sent there, so only
// this machine is accepted, by its IP address: a name could lead anywhere. Empty means Discord.
func apiURL(value string) (string, error) {
	if value == "" {
		return "", nil
	}
	address, err := url.Parse(value)
	if err != nil || address.Scheme != "http" || address.User != nil || !net.ParseIP(address.Hostname()).IsLoopback() {
		return "", errors.New("GLYRIA_API_URL is only for tests, and must look like http://127.0.0.1:8080. Remove it to use Discord")
	}
	return value, nil
}
