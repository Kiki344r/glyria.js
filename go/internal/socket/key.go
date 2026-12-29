package socket

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
)

// The bot and this process check each other: see packages/socket/src/proof.ts for what it protects.
//
// The role keeps a proof of one side from being sent back as the proof of the other, and the address
// keeps a proof obtained from the process of one project from being used for another.
const (
	serverRole = "glyria server"
	botRole    = "glyria bot"
	keySize    = 32
)

func readKey(path string) ([]byte, error) {
	key, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(key) != keySize {
		return nil, fmt.Errorf("%s is not a key of %d bytes: delete it", path, keySize)
	}
	return key, nil
}

func newNonce() string {
	nonce := make([]byte, 32)
	// Never fails since Go 1.24.
	_, _ = rand.Read(nonce)
	return hex.EncodeToString(nonce)
}

func prove(key []byte, role, address, nonce string) string {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(role + "\x00" + address + "\x00" + nonce))
	return hex.EncodeToString(mac.Sum(nil))
}
