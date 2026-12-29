package rest

import (
	"encoding/json"
	"math"
	"net/http"
	"strconv"
	"time"
)

// quota is what the X-RateLimit headers of an answer say.
type quota struct {
	// known is false when the answer has no such headers.
	known      bool
	bucket     string
	limit      int
	remaining  int
	resetAfter time.Duration
	// none tells that the route has no limit: it succeeded without these headers.
	none bool
}

func readQuota(status int, header http.Header) quota {
	limit, limitErr := strconv.Atoi(header.Get("X-RateLimit-Limit"))
	remaining, remainingErr := strconv.Atoi(header.Get("X-RateLimit-Remaining"))
	resetAfter, ok := parseSeconds(header.Get("X-RateLimit-Reset-After"))
	bucket := header.Get("X-RateLimit-Bucket")
	if limitErr != nil || remainingErr != nil || !ok || bucket == "" {
		return quota{none: status >= 200 && status < 300}
	}
	return quota{
		known: true, bucket: bucket, resetAfter: resetAfter,
		limit: max(limit, 1), remaining: max(remaining, 0),
	}
}

type scope int

const (
	// scopeUser is the limit of the bot on one bucket.
	scopeUser scope = iota
	// scopeShared is the limit of a resource, whoever uses it.
	scopeShared
	// scopeGlobal is the limit of the bot on the whole API.
	scopeGlobal
	// scopeIP is a block by Cloudflare, before the request reaches Discord.
	scopeIP
)

// defaultIPBlock is used when Cloudflare does not say how long to wait.
const defaultIPBlock = time.Minute

// limited describes a 429.
type limited struct {
	scope scope
	wait  time.Duration
	// known is false when nothing tells when to try again.
	known bool
}

func readLimited(header http.Header, body []byte) limited {
	var details struct {
		RetryAfter *float64 `json:"retry_after"`
		Global     bool     `json:"global"`
	}
	fromDiscord := json.Unmarshal(body, &details) == nil
	wait, known := parseSeconds(header.Get("Retry-After"))
	if details.RetryAfter != nil {
		// More precise than the header, which is rounded up.
		wait, known = toDuration(*details.RetryAfter), true
	}
	result := limited{wait: wait, known: known}
	switch {
	case !fromDiscord:
		result.scope = scopeIP
		if !known {
			result.wait, result.known = defaultIPBlock, true
		}
	case header.Get("X-RateLimit-Scope") == "shared":
		result.scope = scopeShared
	case details.Global, header.Get("X-RateLimit-Scope") == "global", header.Get("X-RateLimit-Global") == "true":
		result.scope = scopeGlobal
	}
	return result
}

func parseSeconds(text string) (time.Duration, bool) {
	seconds, err := strconv.ParseFloat(text, 64)
	if err != nil || math.IsNaN(seconds) {
		return 0, false
	}
	return toDuration(seconds), true
}

// toDuration rounds up: a request sent a moment too early is refused.
func toDuration(seconds float64) time.Duration {
	const longest = 30 * 24 * time.Hour
	seconds = min(max(seconds, 0), longest.Seconds())
	return time.Duration(math.Ceil(seconds*1000)) * time.Millisecond
}
