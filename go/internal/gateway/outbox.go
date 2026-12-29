package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"time"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

const (
	// maxPayload is the limit of Discord, which closes the connection beyond it.
	maxPayload = 4096
	// Discord accepts 120 payloads per 60 seconds and per connection. The difference is kept for the
	// identify and the heartbeats, and the longer window absorbs the network delays.
	maxCommands   = 110
	commandWindow = 61 * time.Second
)

const (
	opPresence   = 3
	opVoiceState = 4
	opMembers    = 8
	opSoundboard = 31
	opChannels   = 43
)

// command is a payload the bot asks to send.
type command struct {
	// ctx ends when nobody waits for the command any more. It is then not sent.
	ctx     context.Context
	op      int
	data    json.RawMessage
	payload []byte
	// answer is nil when no bot waits for the result.
	answer func(failure *socket.Error)
}

func newCommand(op int, data json.RawMessage) (*command, *socket.Error) {
	switch op {
	case opPresence, opVoiceState, opMembers, opSoundboard, opChannels:
	default:
		return nil, &socket.Error{
			Code:    codeInvalid,
			Message: fmt.Sprintf("Opcode %d cannot be sent. Allowed: 3, 4, 8, 31 and 43.", op),
		}
	}
	if len(data) == 0 || string(data) == "null" {
		return nil, &socket.Error{Code: codeInvalid, Message: "The command has no `d`."}
	}
	payload := encode(op, data)
	if len(payload) > maxPayload {
		return nil, &socket.Error{
			Code:    codeInvalid,
			Message: fmt.Sprintf("The command is %d bytes long, but Discord accepts %d at most.", len(payload), maxPayload),
		}
	}
	return &command{op: op, data: data, payload: payload}, nil
}

// encode builds a payload. The data must be valid JSON.
func encode(op int, data []byte) []byte {
	var payload bytes.Buffer
	fmt.Fprintf(&payload, `{"op":%d,"d":`, op)
	_ = json.Compact(&payload, data)
	payload.WriteByte('}')
	return payload.Bytes()
}

func (c *command) finish(failure *socket.Error) {
	if c.answer != nil {
		// A bot that does not read its socket must not delay the heartbeats.
		go c.answer(failure)
	}
}

// outbox keeps the commands until the connection can send them, in order.
type outbox struct {
	// changed receives a value after a command was added.
	changed chan struct{}

	mu       sync.Mutex
	commands []*command
	closed   bool
}

func newOutbox() *outbox { return &outbox{changed: make(chan struct{}, 1)} }

// push adds a command, unless the outbox is closed.
func (o *outbox) push(command *command) bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.closed {
		return false
	}
	o.commands = append(o.commands, command)
	o.wake()
	return true
}

func (o *outbox) wake() {
	select {
	case o.changed <- struct{}{}:
	default:
	}
}

// first returns the next command without removing it, or nil. It forgets the cancelled ones.
func (o *outbox) first() *command {
	o.mu.Lock()
	defer o.mu.Unlock()
	for len(o.commands) > 0 && o.commands[0].ctx.Err() != nil {
		o.shift()
	}
	if len(o.commands) == 0 {
		return nil
	}
	return o.commands[0]
}

// sent removes the command returned by first.
func (o *outbox) sent() {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.shift()
}

func (o *outbox) shift() {
	o.commands[0] = nil
	o.commands = o.commands[1:]
}

// close refuses the commands left and the next ones.
func (o *outbox) close(failure *socket.Error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.closed = true
	for _, command := range o.commands {
		command.finish(failure)
	}
	o.commands = nil
}

// sendLimit counts the commands of a connection, over a sliding window.
type sendLimit struct {
	sentAt [maxCommands]time.Time
	oldest int
}

// wait returns how long to wait before the next command.
func (l *sendLimit) wait() time.Duration {
	return max(0, commandWindow-time.Since(l.sentAt[l.oldest]))
}

func (l *sendLimit) count() {
	l.sentAt[l.oldest] = time.Now()
	l.oldest = (l.oldest + 1) % maxCommands
}
