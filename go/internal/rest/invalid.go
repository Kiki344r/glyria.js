package rest

import (
	"fmt"
	"sync"
	"time"
)

const (
	// invalidLimit is how many invalid requests in invalidPeriod make Discord block an IP address.
	invalidLimit  = 10_000
	invalidPeriod = 10 * time.Minute
	// The first warning comes at half of the limit, then every invalidStep.
	invalidWarning = invalidLimit / 2
	invalidStep    = 1_000
	invalidSlot    = 10 * time.Second
)

// invalidCounter counts the 401, 403 and 429 answers of the last 10 minutes, whatever the token:
// the limit applies to the IP address.
type invalidCounter struct {
	mu sync.Mutex
	// slots count periods of 10 seconds, which is enough precision for a warning.
	slots  [invalidPeriod/invalidSlot + 1]int
	last   int64
	warned int
}

// add counts one invalid request, and returns a warning when there is something new to say.
func (c *invalidCounter) add(now time.Time) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	size := int64(len(c.slots))
	current := now.UnixNano() / int64(invalidSlot)
	for slot := max(c.last+1, current-size+1); slot <= current; slot++ {
		c.slots[slot%size] = 0
	}
	c.last = max(c.last, current)
	c.slots[c.last%size]++

	total := 0
	for _, count := range c.slots {
		total += count
	}
	if total < invalidWarning-invalidStep {
		c.warned = 0
	}
	if total < invalidWarning || total < c.warned+invalidStep {
		return ""
	}
	c.warned = total
	return fmt.Sprintf(
		"Discord refused %d requests in the last 10 minutes (status 401, 403 or 429). At %d, it blocks this IP address for a while. Check the bot token and the permissions of the bot, and send fewer requests.",
		total, invalidLimit,
	)
}
