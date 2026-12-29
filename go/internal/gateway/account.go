package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Kiki344r/glyria.js/go/internal/events"
)

const (
	// identifySpacing covers the limit of max_concurrency identifies per 5 seconds: a shard always
	// counts in the same group, where only one is allowed. The margin absorbs the network delays.
	identifySpacing = 5*time.Second + 500*time.Millisecond
	// identifyReserve is never used: Discord resets the token of a bot that reaches the limit.
	identifyReserve = 1
	lookupTimeout   = time.Minute
	// lowQuota is the part of the quota, one tenth, under which the developer is warned.
	lowQuota = 10
)

// warner tells the bot about a problem, and returns false when no bot is there. A lasting problem
// is also told to the bots that connect before it is solved.
type warner func(message string, lasting bool) bool

// account is what Discord counts per bot, whatever the number of sessions. Its fields are only used
// by the running shard, except queue, which the service gives to the next shard.
type account struct {
	token      string
	gatewayBot func(ctx context.Context, token string) (json.RawMessage, error)
	queue      *events.Queue

	// url is empty until the first lookup. It is kept for when a later lookup fails.
	url       string
	total     int
	remaining int
	resetAt   time.Time
	// warnedLow tells that the bot already knows that the quota is low.
	warnedLow    bool
	identifiedAt time.Time
}

// prepareIdentify waits until the limits allow an identify, and returns the URL to connect to.
func (a *account) prepareIdentify(ctx context.Context, warn warner) (string, error) {
	if err := sleep(ctx, identifySpacing-time.Since(a.identifiedAt)); err != nil {
		return "", err
	}
	for warned := false; ; warned = true {
		if err := a.lookup(ctx); err != nil && (a.url == "" || errors.Is(err, ErrUnauthorized)) {
			return "", err
		}
		wait := time.Until(a.resetAt)
		if a.remaining > identifyReserve || wait <= 0 {
			a.warnLow(warn)
			return a.url, nil
		}
		if !warned {
			warn(fmt.Sprintf("The bot started too many sessions with Discord, and must wait %s, until %s, before "+
				"the next one. Glyria waits because Discord resets the token of a bot that exceeds this quota "+
				"(%d sessions per 24 hours). Check that the bot does not restart in a loop.",
				wait.Round(time.Second), formatTime(a.resetAt), a.total), true)
		}
		if err := sleep(ctx, wait); err != nil {
			return "", err
		}
	}
}

// warnLow warns once, until the quota is no longer low.
func (a *account) warnLow(warn warner) {
	if a.remaining > a.total/lowQuota || !time.Now().Before(a.resetAt) {
		a.warnedLow = false
		return
	}
	if !a.warnedLow {
		a.warnedLow = warn(fmt.Sprintf("The bot can start only %d more sessions with Discord until %s, out of %d. "+
			"Glyria will then wait, because Discord resets the token of a bot that exceeds this quota. "+
			"Check that the bot does not restart in a loop.",
			a.remaining-identifyReserve, formatTime(a.resetAt), a.total), false)
	}
}

func formatTime(at time.Time) string { return at.UTC().Format("2006-01-02 15:04:05 UTC") }

// identified counts an identify.
func (a *account) identified() {
	a.identifiedAt = time.Now()
	a.remaining--
}

// lookup asks Discord for the URL and for the identifies left, which other processes may have used.
func (a *account) lookup(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, lookupTimeout)
	defer cancel()
	body, err := a.gatewayBot(ctx, a.token)
	if err != nil {
		return err
	}
	var answer struct {
		URL   string `json:"url"`
		Limit *struct {
			Total      int   `json:"total"`
			Remaining  int   `json:"remaining"`
			ResetAfter int64 `json:"reset_after"`
		} `json:"session_start_limit"`
	}
	if err := json.Unmarshal(body, &answer); err != nil {
		return fmt.Errorf("invalid answer to GET /gateway/bot: %w", err)
	}
	if answer.URL == "" || answer.Limit == nil {
		return errors.New("invalid answer to GET /gateway/bot: url or session_start_limit is missing")
	}
	a.url = answer.URL
	a.total = answer.Limit.Total
	a.remaining = answer.Limit.Remaining
	// One more second, so that the limit is not checked again a moment too early.
	a.resetAt = time.Now().Add(time.Duration(answer.Limit.ResetAfter)*time.Millisecond + time.Second)
	return nil
}

func sleep(ctx context.Context, duration time.Duration) error {
	if duration <= 0 {
		return ctx.Err()
	}
	timer := time.NewTimer(duration)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
