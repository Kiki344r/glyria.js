package rest

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"strings"
	"unicode/utf8"
)

const maxReasonLength = 512

// Request is a call to the Discord API.
type Request struct {
	Method string
	// Path has no version, such as "/channels/123/messages".
	Path  string
	Query url.Values
	// Body is sent as is, or as payload_json when there are files.
	Body  json.RawMessage
	Files []File
	// Reason is shown in the audit log. It is not encoded yet.
	Reason string
}

// File is a file to upload.
type File struct {
	Name string
	// ContentType is optional.
	ContentType string
	// Field is the form field. Defaults to files[n].
	Field string
	Data  []byte
}

// Response is what Discord answered. Both fields are empty when there is no content.
type Response struct {
	// JSON is the body when it is JSON.
	JSON json.RawMessage
	// Binary is the body when it is anything else.
	Binary []byte
}

// Error is a refusal of Discord.
type Error struct {
	Status int
	// Body is what Discord sent, usually JSON.
	Body []byte
}

func (e *Error) Error() string {
	return fmt.Sprintf("Discord answered with status %d: %.300s", e.Status, e.Body)
}

// prepared is a checked request, ready to be sent as many times as needed.
type prepared struct {
	method string
	url    string
	route  route
	header http.Header
	// body is a list of parts, so that files are not copied.
	body [][]byte
	// repeatable tells that sending the request twice has the same effect as once.
	repeatable bool
}

func prepare(baseURL, userAgent, token string, request Request) (*prepared, error) {
	switch request.Method {
	case http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
	default:
		return nil, fmt.Errorf("unknown method %q: use GET, POST, PUT, PATCH or DELETE", request.Method)
	}
	segments, err := splitPath(request.Path)
	if err != nil {
		return nil, err
	}
	result := &prepared{
		method: request.Method,
		url:    baseURL + "/" + strings.Join(segments, "/"),
		route:  parseRoute(request.Method, segments, botIDOf(token)),
		header: http.Header{"User-Agent": {userAgent}},
	}
	result.repeatable = isRepeatable(request, result.route)
	if len(request.Query) > 0 {
		result.url += "?" + request.Query.Encode()
	}
	if !result.route.anonymous {
		result.header.Set("Authorization", "Bot "+token)
	}
	if request.Reason != "" {
		if utf8.RuneCountInString(request.Reason) > maxReasonLength {
			return nil, fmt.Errorf("the audit log reason is longer than %d characters", maxReasonLength)
		}
		result.header.Set("X-Audit-Log-Reason", url.PathEscape(request.Reason))
	}
	if len(request.Files) > 0 {
		body, contentType, err := encodeForm(request.Body, request.Files)
		if err != nil {
			return nil, err
		}
		result.body = body
		result.header.Set("Content-Type", contentType)
	} else if len(request.Body) > 0 {
		result.body = [][]byte{request.Body}
		result.header.Set("Content-Type", "application/json")
	}
	return result, nil
}

// isRepeatable tells whether a request that may have succeeded can be sent again.
//
// GET changes nothing. PUT, DELETE and PATCH describe the final state in the Discord API, so the
// second time changes nothing more. The exceptions are PATCH with files, which may attach them
// twice, and POST, which creates something. A POST is still safe for a message that has a nonce
// and enforce_nonce: Discord then returns the first message instead of creating another one.
func isRepeatable(request Request, route route) bool {
	switch request.Method {
	case http.MethodPatch:
		return len(request.Files) == 0
	case http.MethodPost:
		if route.name != "POST /channels/:id/messages" {
			return false
		}
		var message struct {
			Nonce        any  `json:"nonce"`
			EnforceNonce bool `json:"enforce_nonce"`
		}
		err := json.Unmarshal(request.Body, &message)
		return err == nil && message.EnforceNonce && message.Nonce != nil && message.Nonce != ""
	}
	return true
}

func encodeForm(body json.RawMessage, files []File) ([][]byte, string, error) {
	var buffer bytes.Buffer
	form := multipart.NewWriter(&buffer)
	var parts [][]byte
	// add writes the header of a part, then puts its content after it without copying it.
	add := func(disposition, contentType string, content []byte) error {
		buffer.Reset()
		if _, err := form.CreatePart(textproto.MIMEHeader{
			"Content-Disposition": {disposition},
			"Content-Type":        {contentType},
		}); err != nil {
			return err
		}
		parts = append(parts, bytes.Clone(buffer.Bytes()), content)
		return nil
	}
	if len(body) > 0 {
		if err := add(`form-data; name="payload_json"`, "application/json", body); err != nil {
			return nil, "", err
		}
	}
	for i, file := range files {
		if file.Name == "" {
			return nil, "", fmt.Errorf("file %d has no name: Discord needs one, with its extension", i)
		}
		field := file.Field
		if field == "" {
			field = fmt.Sprintf("files[%d]", i)
		}
		contentType := file.ContentType
		if contentType == "" {
			contentType = "application/octet-stream"
		} else if _, _, err := mime.ParseMediaType(contentType); err != nil {
			return nil, "", fmt.Errorf("the content type of file %q is invalid: use a MIME type such as image/png", file.Name)
		}
		if err := add(multipart.FileContentDisposition(field, file.Name), contentType, file.Data); err != nil {
			return nil, "", err
		}
	}
	buffer.Reset()
	if err := form.Close(); err != nil {
		return nil, "", err
	}
	return append(parts, buffer.Bytes()), form.FormDataContentType(), nil
}

// openBody returns a new reader of the body, and its size.
func (p *prepared) openBody() (io.ReadCloser, int64) {
	if len(p.body) == 0 {
		return http.NoBody, 0
	}
	var size int64
	readers := make([]io.Reader, len(p.body))
	for i, part := range p.body {
		size += int64(len(part))
		readers[i] = bytes.NewReader(part)
	}
	return io.NopCloser(io.MultiReader(readers...)), size
}

// withoutURL removes the URL from a network error: it can contain the token of a webhook.
func withoutURL(err error) error {
	var failure *url.Error
	if errors.As(err, &failure) {
		return failure.Err
	}
	return err
}
