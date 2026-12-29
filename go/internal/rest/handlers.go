package rest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

// Register adds the methods of the service to a socket server.
func (s *Service) Register(server *socket.Server) {
	server.Handle("rest.connect", s.handleConnect)
	server.Handle("rest.request", s.handleRequest)
}

func (s *Service) handleConnect(r *socket.Request) {
	params := struct {
		Token       string `json:"token"`
		GlobalLimit int    `json:"globalLimit"`
	}{GlobalLimit: defaultGlobalLimit}
	if err := json.Unmarshal(r.Params, &params); err != nil {
		fail(r, errors.New("the token must be a string, and globalLimit a whole number"))
		return
	}
	if err := checkToken(params.Token); err != nil {
		fail(r, err)
		return
	}
	if params.GlobalLimit < 1 {
		fail(r, errors.New("globalLimit must be at least 1 request per second"))
		return
	}
	s.laneOf(params.Token).connect(params.GlobalLimit)

	bot := r.Conn()
	s.mu.Lock()
	_, connected := s.bots[bot]
	s.bots[bot] = params.Token
	s.mu.Unlock()
	if !connected {
		go func() {
			<-bot.Done()
			s.mu.Lock()
			defer s.mu.Unlock()
			delete(s.bots, bot)
		}()
	}
	r.Reply(nil, nil)
}

func (s *Service) handleRequest(r *socket.Request) {
	s.mu.Lock()
	token, ok := s.bots[r.Conn()]
	s.mu.Unlock()
	if !ok {
		fail(r, errors.New("rest.connect must be called before rest.request"))
		return
	}
	request, err := decodeRequest(r.Params, r.Binary)
	if err != nil {
		fail(r, err)
		return
	}
	// Queued here and not in the goroutine, which keeps the order of the bot.
	queued, err := s.queue(token, request)
	if err != nil {
		fail(r, err)
		return
	}
	go func() {
		response, err := s.finish(r.Context(), queued)
		if err != nil {
			fail(r, err)
			return
		}
		r.Reply(response.JSON, response.Binary)
	}()
}

func fail(r *socket.Request, err error) {
	var refused *Error
	if !errors.As(err, &refused) {
		if !errors.Is(err, context.Canceled) {
			r.Fail(&socket.Error{Code: "rest_failed", Message: err.Error()})
		}
		return
	}
	data := struct {
		Status int             `json:"status"`
		Body   json.RawMessage `json:"body,omitempty"`
	}{Status: refused.Status}
	if json.Valid(refused.Body) {
		data.Body = refused.Body
	}
	r.Fail(&socket.Error{Code: "rest_refused", Message: "Discord refused the request.", Data: data})
}

func decodeRequest(params json.RawMessage, binary []byte) (Request, error) {
	var call struct {
		Method string                     `json:"method"`
		Path   string                     `json:"path"`
		Query  map[string]json.RawMessage `json:"query"`
		Body   json.RawMessage            `json:"body"`
		Reason string                     `json:"reason"`
		Files  []struct {
			Name        string `json:"name"`
			ContentType string `json:"contentType"`
			Field       string `json:"field"`
			Size        int    `json:"size"`
		} `json:"files"`
	}
	if err := json.Unmarshal(params, &call); err != nil {
		return Request{}, fmt.Errorf("the request is invalid: %w", err)
	}
	request := Request{Method: call.Method, Path: call.Path, Body: call.Body, Reason: call.Reason}
	for _, file := range call.Files {
		if file.Size < 0 || file.Size > len(binary) {
			return Request{}, errors.New("the sizes of the files do not match their content")
		}
		request.Files = append(request.Files, File{
			Name: file.Name, ContentType: file.ContentType, Field: file.Field, Data: binary[:file.Size],
		})
		binary = binary[file.Size:]
	}
	if len(binary) > 0 {
		return Request{}, errors.New("the sizes of the files do not match their content")
	}
	query, err := decodeQuery(call.Query)
	request.Query = query
	return request, err
}

// decodeQuery repeats the parameters that have several values, as Discord expects.
func decodeQuery(params map[string]json.RawMessage) (url.Values, error) {
	query := url.Values{}
	for name, raw := range params {
		var values []json.RawMessage
		if json.Unmarshal(raw, &values) != nil {
			values = []json.RawMessage{raw}
		}
		for _, value := range values {
			// Numbers and booleans are written the same way in JSON and in a URL.
			text := string(value)
			switch text[0] {
			case 'n': // null, which is how JSON writes undefined in an array
				continue
			case '{', '[':
				return nil, fmt.Errorf("the query parameter %q must be a string, a number, a boolean, or a list of them", name)
			case '"':
				if err := json.Unmarshal(value, &text); err != nil {
					return nil, err
				}
			}
			query.Add(name, text)
		}
	}
	return query, nil
}

// warn tells every bot. It does not wait for the ones that are late.
func (s *Service) warn(message string) {
	data, err := json.Marshal(map[string]string{"message": message})
	if err != nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for bot := range s.bots {
		go func() { _ = bot.Send("rest.warning", data) }()
	}
}
