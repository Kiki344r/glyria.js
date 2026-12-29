package socket

import (
	"bytes"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"testing"
)

// Same values as in packages/socket/test/proof.test.ts.
func TestProofBytes(t *testing.T) {
	const want = "db2db73b76e1e6335d049115ea38f0aa5e6f0cb42a340b10566a3f516ef18a7f"
	if got := prove(bytes.Repeat([]byte{7}, keySize), serverRole, "/tmp/a.sock", "0011"); got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func keyed(t *testing.T) (*Server, []byte) {
	key := bytes.Repeat([]byte{7}, keySize)
	path := filepath.Join(t.TempDir(), "key")
	if err := os.WriteFile(path, key, 0o600); err != nil {
		t.Fatal(err)
	}
	server := NewServer("")
	server.RequireKey("address", path)
	server.Handle("ping", func(r *Request) { r.Reply([]byte(`"pong"`), nil) })
	return server, key
}

func send(bot net.Conn, kind Kind, id uint32, value any) error {
	body, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return writeFrame(bot, Frame{Kind: kind, ID: id, JSON: body})
}

var ping = map[string]string{"method": "ping"}

func TestBothSidesProveThemselves(t *testing.T) {
	server, key := keyed(t)
	bot, _ := start(t, server)
	if err := send(bot, KindHello, 0, hello{Protocol: ProtocolVersion, Nonce: "abcd"}); err != nil {
		t.Fatal(err)
	}
	answer, err := readFrame(bot)
	if err != nil {
		t.Fatal(err)
	}
	var greeting hello
	if err := json.Unmarshal(answer.JSON, &greeting); err != nil {
		t.Fatal(err)
	}
	if greeting.Proof != prove(key, serverRole, "address", "abcd") {
		t.Fatalf("wrong proof: %+v", greeting)
	}
	_ = send(bot, KindHello, 0, hello{Proof: prove(key, botRole, "address", greeting.Nonce)})
	_ = send(bot, KindRequest, 1, ping)
	if frame, err := readFrame(bot); err != nil || string(frame.JSON) != `"pong"` {
		t.Fatalf("got %+v, %v", frame, err)
	}
}

func TestBotWithoutTheKeyIsRefused(t *testing.T) {
	for name, attempt := range map[string]func(nonce string) (Kind, any){
		"wrong key": func(nonce string) (Kind, any) {
			return KindHello, hello{Proof: prove(make([]byte, keySize), botRole, "address", nonce)}
		},
		"proof of the server sent back": func(nonce string) (Kind, any) {
			key := bytes.Repeat([]byte{7}, keySize)
			return KindHello, hello{Proof: prove(key, serverRole, "address", nonce)}
		},
		"no proof": func(string) (Kind, any) { return KindRequest, ping },
	} {
		t.Run(name, func(t *testing.T) {
			server, _ := keyed(t)
			bot, done := start(t, server)
			greeting := greet(t, bot, ProtocolVersion)
			kind, value := attempt(greeting.Nonce)
			_ = send(bot, kind, 1, value)
			if err := <-done; err == nil {
				t.Fatal("the bot was accepted")
			}
		})
	}
}
