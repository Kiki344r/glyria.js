package rest

import (
	"context"
	"slices"
	"sync"
	"sync/atomic"
	"time"
)

const (
	sweepInterval = time.Minute
	// tokenCheckInterval limits how often a 401 makes Glyria check the token.
	tokenCheckInterval = time.Minute
)

// lane applies the rate limits of one identity: a bot token, or the IP address for the requests
// sent without the token.
type lane struct {
	token string
	// ipBlockedUntil is shared by every lane, in Unix nanoseconds.
	ipBlockedUntil *atomic.Int64

	mu      sync.Mutex
	lastSeq uint64
	buckets map[string]*bucket
	// hashes gives the X-RateLimit-Bucket of each route.
	hashes map[string]string
	global globalLimit
	// line are the buckets that wait for the global limit, served in turn.
	line        []*bucket
	lineTimer   *time.Timer
	servingLine bool

	// refusals are the webhooks that must not be called anymore.
	refusals map[string]refusal
	// dead is set when Discord does not accept the token anymore.
	dead      *Error
	checkedAt time.Time
	sweptAt   time.Time
}

type refusal struct {
	reason *Error
	until  time.Time
}

func newLane(token string, ipBlockedUntil *atomic.Int64) *lane {
	return &lane{
		token:          token,
		ipBlockedUntil: ipBlockedUntil,
		buckets:        map[string]*bucket{},
		hashes:         map[string]string{},
		global:         globalLimit{perSecond: defaultGlobalLimit},
		refusals:       map[string]refusal{},
		sweptAt:        time.Now(),
	}
}

// connect is called when a bot starts. A dead token gets another chance: the developer may have
// restarted the bot after a problem on the side of Discord.
func (l *lane) connect(globalLimit int) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.global.perSecond = globalLimit
	l.dead = nil
	l.checkedAt = time.Time{}
	l.serveLine()
}

// enqueue gives a place to a request. Call wait next.
func (l *lane) enqueue(r route) *ticket {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if now.Sub(l.sweptAt) >= sweepInterval {
		l.sweep(now)
	}
	l.lastSeq++
	t := &ticket{seq: l.lastSeq, route: r, turn: make(chan *Error, 1)}
	l.place(t, now)
	return t
}

// place puts a ticket in its queue, or refuses it.
func (l *lane) place(t *ticket, now time.Time) {
	if l.dead != nil {
		t.turn <- l.dead
		return
	}
	if refused, ok := l.refusals[t.route.webhook]; ok && refused.until.After(now) {
		t.turn <- refused.reason
		return
	}
	b := l.bucketOf(t.route)
	b.insert(t)
	l.advance(b)
}

func (l *lane) bucketOf(r route) *bucket {
	// Until Discord names the bucket, each route has its own.
	name, ok := l.hashes[r.name]
	if !ok {
		name = r.name
	}
	return l.bucketNamed(name, r.major)
}

func (l *lane) bucketNamed(name, major string) *bucket {
	key := name + "|" + major
	b, ok := l.buckets[key]
	if !ok {
		b = &bucket{key: key, major: major, flying: map[*ticket]struct{}{}}
		l.buckets[key] = b
	}
	return b
}

// wait returns when the request can be sent, or with the reason why it cannot. Call done after a
// nil error, and only then.
func (l *lane) wait(ctx context.Context, t *ticket) error {
	select {
	case refused := <-t.turn:
		return asError(refused)
	case <-ctx.Done():
		if l.abandon(t) {
			return context.Cause(ctx)
		}
		// The turn came at the same moment.
		return asError(<-t.turn)
	}
}

// asError avoids a non-nil error that holds a nil pointer.
func asError(refused *Error) error {
	if refused == nil {
		return nil
	}
	return refused
}

// abandon removes a ticket from its queue, and tells whether it was still there.
func (l *lane) abandon(t *ticket) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if t.bucket == nil {
		return false
	}
	index := slices.Index(t.bucket.queue, t)
	if index < 0 {
		return false
	}
	t.bucket.queue = slices.Delete(t.bucket.queue, index, index+1)
	return true
}

// advance sends every request of a bucket that can be sent now, and makes sure that something
// calls it again for the others: a timer, the end of a request, or the line of the global limit.
func (l *lane) advance(b *bucket) {
	for len(b.queue) > 0 && b.writing == 0 && !b.waiting {
		now := time.Now()
		freeAt := later(b.freeAt(now), time.Unix(0, l.ipBlockedUntil.Load()))
		if freeAt.After(now) {
			if b.timer != nil {
				b.timer.Stop()
			}
			b.timer = time.AfterFunc(freeAt.Sub(now), func() {
				l.mu.Lock()
				defer l.mu.Unlock()
				l.advance(b)
			})
			return
		}
		if !b.hasRoom(now) {
			return
		}
		t := b.queue[0]
		if !t.route.exempt {
			// A bucket that just arrived does not pass the ones already in the line.
			passes := len(l.line) == 0 || l.servingLine
			if !passes || l.global.nextAt(now).After(now) {
				b.waiting = true
				l.line = append(l.line, b)
				if !l.servingLine {
					l.serveLine()
				}
				return
			}
			l.global.take(now)
		}
		b.queue[0] = nil
		b.queue = b.queue[1:]
		b.remaining--
		t.writing = true
		t.attempt++
		b.fly(t)
		t.turn <- nil
	}
}

// serveLine gives the global limit to the buckets that wait for it, one request each in turn.
func (l *lane) serveLine() {
	l.servingLine = true
	defer func() { l.servingLine = false }()
	for len(l.line) > 0 {
		now := time.Now()
		if next := l.global.nextAt(now); next.After(now) {
			if l.lineTimer != nil {
				l.lineTimer.Stop()
			}
			l.lineTimer = time.AfterFunc(next.Sub(now), func() {
				l.mu.Lock()
				defer l.mu.Unlock()
				l.serveLine()
			})
			return
		}
		b := l.line[0]
		l.line[0] = nil
		l.line = l.line[1:]
		b.waiting = false
		l.advance(b)
	}
}

// written tells that Discord has the whole request: the next one of the bucket can follow. The
// attempt ignores a call that comes late, from a previous try.
func (l *lane) written(t *ticket, attempt int) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if t.attempt == attempt && t.writing {
		l.stopWriting(t)
		l.advance(t.bucket)
	}
}

func (l *lane) stopWriting(t *ticket) {
	if t.writing {
		t.writing = false
		t.bucket.writing--
	}
}

// retry asks to send a request again.
type retry struct {
	after time.Duration
	// global stops the whole lane instead of the bucket.
	global bool
	// ifLatest gives up when a more recent request of the bucket was sent: repeating an old edit
	// after a new one would undo it.
	ifLatest bool
}

// done ends a request. It tells whether the request is back in the queue, before the more recent
// ones: call wait again.
func (l *lane) done(t *ticket, q quota, again *retry) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	l.stopWriting(t)
	if q.known {
		l.learn(t.route.name, q.bucket)
	}
	b := t.bucket
	if q.known {
		b.update(t, q, now)
	} else if q.none && !b.known {
		b.unlimited = true
	}
	delete(b.flying, t)
	if again != nil && again.ifLatest && b.latest > t.seq {
		again = nil
	}
	if again != nil {
		until := now.Add(again.after)
		if again.global {
			l.global.blockedUntil = later(l.global.blockedUntil, until)
		} else {
			b.blockedUntil = later(b.blockedUntil, until)
		}
		l.place(t, now)
	}
	l.advance(b)
	return again != nil
}

// learn moves the requests of a route to the bucket named by Discord.
func (l *lane) learn(name, hash string) {
	if l.hashes[name] == hash {
		return
	}
	l.hashes[name] = hash
	var changed []*bucket
	for key, from := range l.buckets {
		if key == hash+"|"+from.major {
			continue
		}
		isMoved := func(t *ticket) bool { return t.route.name == name }
		var moved []*ticket
		for _, t := range from.queue {
			if isMoved(t) {
				moved = append(moved, t)
			}
		}
		from.queue = slices.DeleteFunc(from.queue, isMoved)
		var flying []*ticket
		for t := range from.flying {
			if isMoved(t) {
				flying = append(flying, t)
			}
		}
		if len(moved)+len(flying) == 0 {
			continue
		}
		to := l.bucketNamed(hash, from.major)
		for _, t := range moved {
			to.insert(t)
		}
		for _, t := range flying {
			delete(from.flying, t)
			if t.writing {
				from.writing--
			}
			t.bucket = to
			to.fly(t)
		}
		to.blockedUntil = later(to.blockedUntil, from.blockedUntil)
		to.latest = max(to.latest, from.latest)
		changed = append(changed, from, to)
	}
	for _, b := range changed {
		l.advance(b)
	}
}

// refuseWebhook stops the requests to a webhook, queued ones included.
func (l *lane) refuseWebhook(webhook string, reason *Error, lifetime time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.refusals[webhook] = refusal{reason, time.Now().Add(lifetime)}
	l.refuseQueued(reason, func(t *ticket) bool { return t.route.webhook == webhook })
}

// kill stops every request that uses the token.
func (l *lane) kill(reason *Error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.dead = reason
	l.refuseQueued(reason, func(*ticket) bool { return true })
}

func (l *lane) refuseQueued(reason *Error, matches func(*ticket) bool) {
	for _, b := range l.buckets {
		b.queue = slices.DeleteFunc(b.queue, func(t *ticket) bool {
			if !matches(t) {
				return false
			}
			t.turn <- reason
			return true
		})
	}
}

// mustCheckToken tells whether a 401 should make the caller check the token.
func (l *lane) mustCheckToken() bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if l.dead != nil || now.Sub(l.checkedAt) < tokenCheckInterval {
		return false
	}
	l.checkedAt = now
	return true
}

// sweep forgets what is no longer useful, so that the memory does not grow with the number of
// channels and interactions.
func (l *lane) sweep(now time.Time) {
	l.sweptAt = now
	for key, b := range l.buckets {
		if b.idle(now) {
			delete(l.buckets, key)
		}
	}
	for webhook, refused := range l.refusals {
		if !refused.until.After(now) {
			delete(l.refusals, webhook)
		}
	}
}
