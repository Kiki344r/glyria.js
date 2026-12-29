package gateway

import (
	"compress/zlib"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"

	"github.com/coder/websocket"
)

const dialTimeout = 30 * time.Second

// payload is a message from Discord. The data stays raw: it is forwarded as it is.
type payload struct {
	Op       int             `json:"op"`
	Data     json.RawMessage `json:"d"`
	Sequence *int64          `json:"s"`
	Name     string          `json:"t"`
}

type dialer struct {
	version string
	client  *http.Client
}

// dial opens a WebSocket. The parameters are the same for every connection, as a resume requires.
func (d dialer) dial(ctx context.Context, address string) (*websocket.Conn, error) {
	target, err := url.Parse(address)
	if err != nil {
		return nil, fmt.Errorf("invalid gateway URL: %w", err)
	}
	query := target.Query()
	query.Set("v", "10")
	query.Set("encoding", "json")
	query.Set("compress", "zlib-stream")
	target.RawQuery = query.Encode()

	ctx, cancel := context.WithTimeout(ctx, dialTimeout)
	defer cancel()
	agent := fmt.Sprintf("DiscordBot (https://js.glyria.app, %s)", d.version)
	conn, _, err := websocket.Dial(ctx, target.String(), &websocket.DialOptions{
		HTTPClient: d.client,
		HTTPHeader: http.Header{"User-Agent": {agent}},
	})
	if err != nil {
		return nil, err
	}
	// READY and GUILD_CREATE have no maximum size.
	conn.SetReadLimit(-1)
	return conn, nil
}

// decoder reads the payloads of a connection. Its messages form a single zlib stream, flushed after
// each payload, so the payloads are decoded one after the other from the inflated stream.
type decoder struct {
	compressed messageReader
	payloads   *json.Decoder
}

func newDecoder(conn *websocket.Conn) *decoder {
	return &decoder{compressed: messageReader{conn: conn}}
}

func (d *decoder) next() (payload, error) {
	if d.payloads == nil {
		// This reads the zlib header, so it waits for the first message.
		inflated, err := zlib.NewReader(&d.compressed)
		if err != nil {
			return payload{}, err
		}
		d.payloads = json.NewDecoder(inflated)
	}
	var received payload
	err := d.payloads.Decode(&received)
	return received, err
}

// messageReader joins the messages of a WebSocket.
type messageReader struct {
	conn    *websocket.Conn
	message io.Reader
}

func (r *messageReader) Read(buffer []byte) (int, error) {
	for {
		if r.message == nil {
			_, message, err := r.conn.Reader(context.Background())
			if err != nil {
				return 0, err
			}
			r.message = message
		}
		n, err := r.message.Read(buffer)
		if err == io.EOF {
			r.message, err = nil, nil
		}
		if n > 0 || err != nil {
			return n, err
		}
	}
}
