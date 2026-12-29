package rest

import (
	"slices"
	"time"
)

// defaultGlobalLimit is the number of requests per second Discord allows to every bot.
const defaultGlobalLimit = 50

// globalLimit spreads the requests so that no period of one second has more than the limit.
type globalLimit struct {
	perSecond int
	// sent are the times of the requests of the last second, oldest first.
	sent         []time.Time
	blockedUntil time.Time
}

// nextAt tells when a request can be sent. A time in the past means now.
func (g *globalLimit) nextAt(now time.Time) time.Time {
	expired := 0
	for expired < len(g.sent) && now.Sub(g.sent[expired]) >= time.Second {
		expired++
	}
	g.sent = slices.Delete(g.sent, 0, expired)
	if len(g.sent) < g.perSecond {
		return g.blockedUntil
	}
	return later(g.blockedUntil, g.sent[len(g.sent)-g.perSecond].Add(time.Second))
}

func (g *globalLimit) take(now time.Time) { g.sent = append(g.sent, now) }
