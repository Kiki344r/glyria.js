// Package events keeps the events of Discord until the bot receives them.
package events

import (
	"encoding/json"
	"sync"
	"time"
)

const (
	maxWaiting = 1000
	maxAge     = 30 * time.Second
	// interactionLifetime is how long Discord waits for the first response to an interaction.
	interactionLifetime = 3 * time.Second
)

// Event is an event received from Discord.
type Event struct {
	ShardID int
	Name    string
	Data    json.RawMessage
}

type waiting struct {
	event      Event
	receivedAt time.Time
}

func (w waiting) expired(limit time.Duration) bool { return time.Since(w.receivedAt) > limit }

// Queue delivers events one at a time, in order. While no bot is attached, it keeps the last 1,000
// events of the last 30 seconds. While a bot is attached, nothing is dropped but the interactions
// that expired: a burst, such as the guilds sent at startup, is larger than that.
//
// An event can be delivered twice when a bot leaves in the middle of a delivery.
type Queue struct {
	mu      sync.Mutex
	changed *sync.Cond
	events  []waiting
	// bot counts the attachments, so that a delivery loop knows it was replaced.
	bot      int
	attached bool
	dropped  int
}

// NewQueue creates an empty queue.
func NewQueue() *Queue {
	queue := &Queue{}
	queue.changed = sync.NewCond(&queue.mu)
	return queue
}

// Push adds an event. It never blocks, so a slow bot cannot delay the heartbeats.
func (q *Queue) Push(event Event) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.events = append(q.events, waiting{event, time.Now()})
	if !q.attached {
		q.trim()
	}
	q.changed.Broadcast()
}

// Attach delivers the waiting events, then the next ones, to a bot that replaces the previous one.
// The bot is detached when deliver fails or when detach is called. Dropped is the number of events
// lost since the last attachment.
func (q *Queue) Attach(deliver func(Event) error) (dropped int, detach func()) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if !q.attached {
		q.trim()
	}
	q.bot++
	q.attached = true
	bot := q.bot
	dropped, q.dropped = q.dropped, 0
	q.changed.Broadcast()
	go q.run(bot, deliver)
	return dropped, func() {
		q.mu.Lock()
		defer q.mu.Unlock()
		q.detach(bot)
	}
}

func (q *Queue) run(bot int, deliver func(Event) error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	for {
		for q.active(bot) && len(q.events) == 0 {
			q.changed.Wait()
		}
		if !q.active(bot) {
			return
		}
		next := q.events[0]
		if next.event.Name == "INTERACTION_CREATE" && next.expired(interactionLifetime) {
			q.drop()
			continue
		}
		q.mu.Unlock()
		err := deliver(next.event)
		q.mu.Lock()
		if err != nil {
			q.detach(bot)
			return
		}
		// Another bot may have taken over during the delivery: the event is then its own.
		if q.active(bot) {
			q.shift()
		}
	}
}

func (q *Queue) active(bot int) bool { return q.attached && q.bot == bot }

func (q *Queue) detach(bot int) {
	if !q.active(bot) {
		return
	}
	q.attached = false
	q.trim()
	q.changed.Broadcast()
}

func (q *Queue) trim() {
	for len(q.events) > 0 && (len(q.events) > maxWaiting || q.events[0].expired(maxAge)) {
		q.drop()
	}
}

func (q *Queue) drop() {
	q.dropped++
	q.shift()
}

func (q *Queue) shift() {
	q.events[0] = waiting{} // lets the memory of the event go
	q.events = q.events[1:]
}
