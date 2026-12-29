package rest

import (
	"cmp"
	"slices"
	"time"
)

// ticket is the place of a request in the queue of its bucket.
type ticket struct {
	// seq is the order in which the bot sent the requests.
	seq    uint64
	route  route
	bucket *bucket
	// turn receives nil when the request can be sent, or why it never will be.
	turn chan *Error
	// attempt counts the times the request was sent.
	attempt int
	// writing is true from the turn of the request until its last byte is sent.
	writing bool
	// overlap counts the requests in flight when this one was sent, and sentAt is the value of
	// bucket.sent at that moment.
	overlap, sentAt int
}

// bucket is a queue of requests that share a rate limit.
type bucket struct {
	key   string
	major string
	queue []*ticket
	// flying are the requests sent to Discord and not answered yet.
	flying map[*ticket]struct{}
	// sent counts the requests sent.
	sent int
	// writing counts the flying requests that are not fully sent. The next one waits for them, so
	// that Discord receives the requests in order.
	writing int
	// latest is the seq of the most recent request sent.
	latest uint64

	// known is false until an answer gives the limit. Requests are then sent one at a time.
	known bool
	// unlimited tells that the route has no limit of its own.
	unlimited bool
	limit     int
	// remaining is only meaningful until resetAt. The next window starts with the first request
	// after it.
	remaining int
	resetAt   time.Time

	blockedUntil time.Time
	timer        *time.Timer
	// waiting tells that the bucket is in the line of the global limit.
	waiting bool
}

func (b *bucket) insert(t *ticket) {
	t.bucket = b
	index, _ := slices.BinarySearchFunc(b.queue, t.seq, func(other *ticket, seq uint64) int {
		return cmp.Compare(other.seq, seq)
	})
	b.queue = slices.Insert(b.queue, index, t)
}

// freeAt tells until when the bucket is stopped. A time in the past means it is not.
func (b *bucket) freeAt(now time.Time) time.Time {
	if b.known && b.remaining <= 0 && b.resetAt.After(now) {
		return later(b.blockedUntil, b.resetAt)
	}
	return b.blockedUntil
}

// hasRoom tells whether one more request can fly. When it cannot, the next answer changes that.
func (b *bucket) hasRoom(now time.Time) bool {
	switch {
	case b.unlimited:
		return true
	case !b.known:
		return len(b.flying) == 0
	case b.resetAt.After(now):
		return b.remaining > 0
	default:
		// The requests in flight may count in the next window.
		return b.limit > len(b.flying)
	}
}

// fly records that a request is on its way.
func (b *bucket) fly(t *ticket) {
	t.overlap = len(b.flying)
	b.sent++
	t.sentAt = b.sent
	b.flying[t] = struct{}{}
	b.latest = max(b.latest, t.seq)
	if t.writing {
		b.writing++
	}
}

// update applies the headers of the answer to t, which is still in flying.
func (b *bucket) update(t *ticket, q quota, now time.Time) {
	// Discord may have answered before it counted the requests sent around the same time, and
	// answers can arrive in any order. Its number is then too high, by the number of those
	// requests at most. It is exact when there are none.
	lowest := q.remaining - t.overlap - (b.sent - t.sentAt)
	expected := lowest
	if b.known {
		expected = b.remaining
		if !b.resetAt.After(now) {
			expected = b.limit - len(b.flying)
		}
	}
	remaining := max(min(expected, q.remaining), lowest)
	b.known, b.unlimited = true, false
	b.limit, b.remaining = q.limit, remaining
	b.resetAt = later(b.resetAt, now.Add(q.resetAfter))
}

func (b *bucket) idle(now time.Time) bool {
	return len(b.queue) == 0 && len(b.flying) == 0 &&
		!b.resetAt.After(now) && !b.blockedUntil.After(now)
}

func later(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}
