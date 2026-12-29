package rest

import (
	"encoding/base64"
	"errors"
	"fmt"
	"net/url"
	"strings"
)

// route is what the rate limits and the authentication depend on.
type route struct {
	// name is the method and the path without its identifiers, such as "GET /channels/:id".
	name string
	// major is the top-level resource, which has its own limits. Empty when there is none.
	major string
	// webhook identifies the webhook of the request. Empty when there is none.
	webhook string
	// interaction tells that webhook is the temporary one of an interaction.
	interaction bool
	// anonymous tells that the secret is in the path. The bot token is not sent.
	anonymous bool
	// exempt tells that the global rate limit does not apply.
	exempt bool
}

// splitPath checks a path and encodes its segments, so that it cannot leave the API: the token
// must never reach another host or another service of Discord.
func splitPath(path string) ([]string, error) {
	rest, ok := strings.CutPrefix(path, "/")
	if !ok {
		return nil, errors.New("the path must start with /, such as /channels/123")
	}
	if strings.ContainsAny(path, "?#") {
		return nil, errors.New("the path must not contain ? or #: use the query option for parameters, and encode other values with encodeURIComponent")
	}
	segments := strings.Split(rest, "/")
	for i, segment := range segments {
		value, err := url.PathUnescape(segment)
		if err != nil {
			return nil, errors.New("the path contains a % that is not an encoded character: encode its values with encodeURIComponent")
		}
		if value == "" {
			return nil, errors.New("the path has an empty segment: an ID is probably missing")
		}
		if strings.ContainsFunc(value, func(r rune) bool { return r < ' ' || r == 0x7f }) {
			return nil, errors.New("the path contains a control character")
		}
		for part := range strings.FieldsFuncSeq(value, func(r rune) bool { return r == '/' || r == '\\' }) {
			if part == "." || part == ".." {
				return nil, errors.New("the path must not contain . or .. segments")
			}
		}
		segments[i] = url.PathEscape(value)
	}
	return segments, nil
}

// parseRoute reads the segments of a path. botID recognizes the webhooks of interactions.
func parseRoute(method string, segments []string, botID string) route {
	var result route
	id := at(segments, 1)
	switch segments[0] {
	case "channels", "guilds":
		if isID(id) {
			result.major = segments[0] + "/" + id
		}
	case "webhooks":
		if isID(id) {
			result.major = "webhooks/" + id
			result.webhook = result.major
		}
		if token := at(segments, 2); token != "" && result.webhook != "" {
			result.major += "/" + token
			result.webhook = result.major
			result.anonymous = true
			result.interaction = isInteraction(id, token, botID)
			result.exempt = result.interaction
		}
	case "interactions":
		if token := at(segments, 2); token != "" {
			result.major = "interactions/" + id + "/" + token
			result.anonymous = true
			result.exempt = true
		}
	}
	names := make([]string, len(segments))
	for i, segment := range segments {
		names[i] = segment
		if i > 0 && isVariable(segments[0], segments[i-1], segment, i) {
			names[i] = ":id"
		}
	}
	result.name = method + " /" + strings.Join(names, "/")
	return result
}

func at(segments []string, index int) string {
	if index < len(segments) {
		return segments[index]
	}
	return ""
}

func isID(segment string) bool {
	return segment != "" && strings.Trim(segment, "0123456789") == ""
}

// isVariable finds the identifiers, so that the number of routes stays small. IDs have digits.
// The others, which can look like words, are found by what comes before them.
func isVariable(first, previous, segment string, index int) bool {
	switch previous {
	case "invites", "templates", "reactions":
		return true
	}
	if index == 2 && (first == "webhooks" || first == "interactions") {
		return true
	}
	return strings.ContainsAny(segment, "0123456789%") ||
		strings.ToLower(segment) != segment
}

// interactionPrefix is how interaction tokens start: "interaction:" in base64.
const interactionPrefix = "aW50ZXJhY3Rpb246"

// isInteraction tells whether /webhooks/{id}/{token} belongs to an interaction. Its ID is then the
// one of the application, which is also the ID of the bot except for the oldest ones. Those are
// recognized by their token. A mistake is harmless: the request only gets the global limit.
func isInteraction(id, token, botID string) bool {
	return id == botID || strings.HasPrefix(token, interactionPrefix)
}

// botIDOf reads the ID of the bot, which is the first part of its token.
func botIDOf(token string) string {
	encoded, _, _ := strings.Cut(token, ".")
	id, err := base64.RawStdEncoding.DecodeString(strings.TrimRight(encoded, "="))
	if err != nil || !isID(string(id)) {
		return ""
	}
	return string(id)
}

// checkToken refuses tokens that cannot be sent in a header, without showing them.
func checkToken(token string) error {
	if token == "" {
		return errors.New("the bot token is empty: copy it from the Discord Developer Portal")
	}
	if strings.HasPrefix(token, "Bot ") {
		return errors.New(`remove "Bot " from the start of the token: Glyria adds it`)
	}
	if index := strings.IndexFunc(token, func(r rune) bool { return r <= ' ' || r > '~' }); index >= 0 {
		return fmt.Errorf("the bot token contains a space or an invalid character at position %d: copy it again from the Discord Developer Portal", index+1)
	}
	return nil
}
