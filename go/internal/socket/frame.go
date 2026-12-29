// Package socket carries messages between the bot and the Go modules of Glyria.js.
//
// The TypeScript side is packages/socket. Any change to the frames must be made on both sides,
// with a new ProtocolVersion.
package socket

import (
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
)

// ProtocolVersion changes whenever the two sides would no longer understand each other.
const ProtocolVersion = 1

// Kind tells what a frame is for.
type Kind uint8

const (
	// KindHello opens the connection, in both directions.
	KindHello Kind = 1
	// KindRequest is a call from the bot.
	KindRequest Kind = 2
	// KindResponse is the result of a request.
	KindResponse Kind = 3
	// KindError is the failure of a request.
	KindError Kind = 4
	// KindCancel tells that the bot no longer waits for a request.
	KindCancel Kind = 5
	// KindEvent is sent to the bot without a request.
	KindEvent Kind = 6
)

const (
	// headerSize is length (4 bytes), kind (1), request ID (4) and JSON length (4).
	headerSize = 13
	// maxFrameSize stops a corrupted length from allocating all the memory. Uploads fit in it.
	maxFrameSize = 512 << 20
)

// ErrFrameTooLarge is returned when a frame exceeds the maximum size.
var ErrFrameTooLarge = errors.New("frame larger than 512 MiB")

// Frame is one message. Integers are big-endian, and the length does not count itself.
type Frame struct {
	Kind Kind
	// ID links a response, an error or a cancellation to its request.
	ID uint32
	// JSON is empty when there is no value.
	JSON []byte
	// Binary carries files, which JSON would make larger.
	Binary []byte
}

func writeFrame(w io.Writer, frame Frame) error {
	length := headerSize - 4 + len(frame.JSON) + len(frame.Binary)
	if length > maxFrameSize {
		return ErrFrameTooLarge
	}
	header := make([]byte, headerSize)
	binary.BigEndian.PutUint32(header, uint32(length))
	header[4] = byte(frame.Kind)
	binary.BigEndian.PutUint32(header[5:], frame.ID)
	binary.BigEndian.PutUint32(header[9:], uint32(len(frame.JSON)))
	parts := net.Buffers{header, frame.JSON}
	if len(frame.Binary) > 0 {
		parts = append(parts, frame.Binary)
	}
	_, err := parts.WriteTo(w)
	return err
}

func readFrame(r io.Reader) (Frame, error) {
	var header [headerSize]byte
	if _, err := io.ReadFull(r, header[:]); err != nil {
		return Frame{}, err
	}
	length := binary.BigEndian.Uint32(header[:])
	jsonLength := binary.BigEndian.Uint32(header[9:])
	if length > maxFrameSize {
		return Frame{}, ErrFrameTooLarge
	}
	if length < headerSize-4 || jsonLength > length-(headerSize-4) {
		return Frame{}, fmt.Errorf("invalid frame: length %d, JSON length %d", length, jsonLength)
	}
	body := make([]byte, length-(headerSize-4))
	if _, err := io.ReadFull(r, body); err != nil {
		return Frame{}, err
	}
	return Frame{
		Kind:   Kind(header[4]),
		ID:     binary.BigEndian.Uint32(header[5:]),
		JSON:   body[:jsonLength:jsonLength],
		Binary: body[jsonLength:],
	}, nil
}
