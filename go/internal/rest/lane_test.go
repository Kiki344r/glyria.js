package rest

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

const second = time.Second

func repeat(path string, count int) []string { return slices.Repeat([]string{path}, count) }

// enforce is a Discord with one fixed window per bucket, which refuses what exceeds it.
func enforce(t *testing.T, limit int, window, latency time.Duration, bucketOf func(received) string) func(http.ResponseWriter, received, int) {
	var mu sync.Mutex
	used := map[string]int{}
	resets := map[string]time.Time{}
	return func(w http.ResponseWriter, r received, _ int) {
		mu.Lock()
		key := bucketOf(r)
		now := time.Now()
		if !resets[key].After(now) {
			used[key], resets[key] = 0, now.Add(window)
		}
		used[key]++
		count, reset := used[key], resets[key]
		mu.Unlock()
		name, _, _ := strings.Cut(key, "|")
		limits(w, name, limit, max(limit-count, 0), reset.Sub(now).Seconds())
		if count > limit {
			t.Errorf("%s exceeded its limit", key)
			replyLimited(w, "user", reset.Sub(now).Seconds())
			return
		}
		time.Sleep(latency)
		w.WriteHeader(204)
	}
}

func TestBucketUsesEveryPlaceAtOnce(t *testing.T) {
	answer := enforce(t, 5, 10*second, second, func(received) string { return "a" })
	withDiscord(t, answer, func(d *discord) {
		d.allowed(d.send("POST", repeat("/channels/1/messages", 12)...))
		// One to learn the limit, four together, then five as soon as the window
		// has certainly reset: its end is known from an answer that took one second.
		d.expectTimes(0, second, second, second, second,
			11*second, 11*second, 11*second, 11*second, 11*second, 22*second, 22*second)
	})
}

func TestOrderIsKept(t *testing.T) {
	answer := enforce(t, 1, second, 100*time.Millisecond, func(received) string { return "a" })
	withDiscord(t, answer, func(d *discord) {
		var paths []string
		for i := range 20 {
			paths = append(paths, fmt.Sprintf("/channels/1/messages/%d", i))
		}
		d.allowed(d.send("DELETE", paths...))
		for i, r := range d.seen() {
			if !strings.HasSuffix(r.URL.Path, paths[i]) {
				t.Fatalf("request %d was %s", i, r.URL.Path)
			}
		}
	})
}

func TestNextRequestWaitsUntilThePreviousIsWritten(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		l := newLane("", new(atomic.Int64))
		r := route{name: "POST /x"}
		first := l.enqueue(r)
		<-first.turn
		l.done(first, quota{known: true, bucket: "a", limit: 5, remaining: 4, resetAfter: second}, nil)
		tickets := []*ticket{l.enqueue(r), l.enqueue(r)}
		<-tickets[0].turn
		if len(tickets[1].turn) != 0 {
			t.Fatal("sent before the previous request was written")
		}
		l.written(tickets[0], 0) // late call of another attempt
		if len(tickets[1].turn) != 0 {
			t.Fatal("a late call was not ignored")
		}
		l.written(tickets[0], 1)
		<-tickets[1].turn
	})
}

func TestMajorResourcesAreIndependent(t *testing.T) {
	answer := enforce(t, 1, 10*second, 0, func(r received) string {
		return "a|" + strings.Split(r.URL.Path, "/")[4]
	})
	withDiscord(t, answer, func(d *discord) {
		d.allowed(d.send("GET", "/channels/1", "/channels/1", "/channels/2", "/channels/2"))
		d.expectTimes(0, 0, 10*second, 10*second)
	})
}

func TestRoutesShareTheBucketOfDiscord(t *testing.T) {
	answer := enforce(t, 2, 10*second, 0, func(received) string { return "shared" })
	withDiscord(t, answer, func(d *discord) {
		d.mustDo("GET", "/channels/1/messages")
		d.mustDo("GET", "/channels/1/pins")
		d.allowed(d.send("GET", "/channels/1/messages", "/channels/1/pins"))
		d.expectTimes(0, 0, 10*second, 10*second)
	})
}

func TestQueuedRequestsMoveToTheNamedBucket(t *testing.T) {
	// The queue of the second route is waiting when Discord reveals that both share a bucket.
	answer := func(w http.ResponseWriter, _ received, n int) {
		time.Sleep(second)
		limits(w, "shared", 10, 10-n, 60)
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		d.allowed(d.send("GET", "/channels/1/a", "/channels/1/b", "/channels/1/b", "/channels/1/a"))
		d.expectCount(4)
		l := d.laneOf(testToken)
		if used := l.buckets["shared|channels/1"]; len(used.queue)+len(used.flying)+used.writing != 0 || used.remaining != 6 {
			t.Errorf("%+v", used)
		}
	})
}

func TestBucketCanChangeItsName(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, n int) {
		limits(w, fmt.Sprintf("bucket%d", n%3), 3, 2, 1)
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		d.allowed(d.send("GET", repeat("/channels/1", 30)...))
		d.expectCount(30)
		for key, b := range d.laneOf(testToken).buckets {
			if len(b.queue)+len(b.flying)+b.writing != 0 {
				t.Errorf("%s is not empty: %+v", key, b)
			}
		}
	})
}

func TestRoutesWithoutLimitRunTogether(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, _ int) { time.Sleep(second); w.WriteHeader(204) }
	withDiscord(t, answer, func(d *discord) {
		d.allowed(d.send("GET", repeat("/gateway/bot", 10)...))
		if d.elapsed() != 2*second {
			t.Errorf("took %s", d.elapsed())
		}
	})
}

func TestUserLimitStopsOneBucket(t *testing.T) {
	answer := func(w http.ResponseWriter, r received, n int) {
		if n == 1 {
			limits(w, "a", 5, 0, 2.5)
			replyLimited(w, "user", 2.5)
			return
		}
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		wait := d.send("GET", "/channels/1", "/channels/1")
		synctest.Wait()
		d.mustDo("GET", "/channels/2")
		d.allowed(wait)
		d.expectTimes(0, 0, 2500*time.Millisecond, 2500*time.Millisecond)
	})
}

func TestSharedLimitWaitsEvenWithRemaining(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, n int) {
		limits(w, "a", 10, 9, 1)
		if n == 1 {
			replyLimited(w, "shared", 1336.57)
			return
		}
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		d.mustDo("PUT", "/channels/1/messages/1/reactions/a:1/@me")
		d.expectTimes(0, 1336570*time.Millisecond)
	})
}

func TestGlobalLimitFromDiscordStopsTheTokenButNotInteractions(t *testing.T) {
	answer := func(w http.ResponseWriter, r received, n int) {
		if n == 1 {
			w.Header().Set("X-RateLimit-Global", "true")
			replyLimited(w, "global", 5)
			return
		}
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		wait := d.send("GET", "/channels/1", "/guilds/2")
		synctest.Wait()
		// Depending on who arrives first, one of the two is refused and waits with the other.
		before := len(d.seen())
		d.mustDo("POST", "/interactions/1/tok/callback")
		d.mustDo("POST", "/webhooks/123/tok")
		d.mustDo("POST", "/webhooks/9/tok") // not the same identity
		if d.elapsed() != 0 {
			t.Errorf("interactions waited %s", d.elapsed())
		}
		d.expectCount(before + 3)
		d.mustDo("GET", "/users/@me")
		if d.elapsed() != 5*second {
			t.Errorf("the token was used after %s", d.elapsed())
		}
		d.allowed(wait)
	})
}

func TestCloudflareStopsEverything(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, n int) {
		if n == 1 {
			w.Header().Set("Retry-After", "600")
			w.WriteHeader(429)
			_, _ = w.Write([]byte("<html>error code: 1015</html>"))
			return
		}
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		wait := d.send("GET", "/channels/1")
		synctest.Wait()
		interaction := d.send("POST", "/interactions/1/tok/callback")
		_, err := d.Do(d.t.Context(), "other", Request{Method: "GET", Path: "/channels/1"})
		if err != nil {
			t.Error(err)
		}
		d.allowed(wait)
		d.allowed(interaction)
		d.expectTimes(0, 600*second, 600*second, 600*second)
	})
}

func TestLimitWithoutDelayIsReturned(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, _ int) { reply(w, 429, `{"code":30034,"message":"Maximum"}`) }
	withDiscord(t, answer, func(d *discord) {
		_, err := d.do("POST", "/applications/1/commands")
		expectStatus(t, err, 429)
		d.expectCount(1)
	})
}

func TestZeroDelayDoesNotLoop(t *testing.T) {
	answer := func(w http.ResponseWriter, _ received, n int) {
		if n < 5 {
			replyLimited(w, "user", 0)
			return
		}
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		d.mustDo("GET", "/channels/1")
		if d.elapsed() != 750*time.Millisecond {
			t.Errorf("took %s", d.elapsed())
		}
	})
}

func TestGlobalLimit(t *testing.T) {
	withDiscord(t, noContent, func(d *discord) {
		d.laneOf(testToken).connect(10)
		var paths []string
		for i := range 35 {
			paths = append(paths, fmt.Sprintf("/channels/%d", i))
		}
		wait := d.send("GET", paths...)
		synctest.Wait()
		d.expectCount(10)
		for i := range 60 {
			d.mustDo("POST", fmt.Sprintf("/interactions/%d/tok/callback", i))
		}
		if d.elapsed() != 0 {
			t.Errorf("interactions waited %s", d.elapsed())
		}
		d.allowed(wait)
		perSecond := map[time.Duration]int{}
		for _, r := range d.seen() {
			if r.Header.Get("Authorization") != "" {
				perSecond[r.at]++
			}
		}
		if fmt.Sprint(perSecond) != "map[0s:10 1s:10 2s:10 3s:5]" {
			t.Error(perSecond)
		}
	})
}

func TestGlobalLimitIsShared(t *testing.T) {
	// A channel with a long queue must not make the others wait.
	withDiscord(t, noContent, func(d *discord) {
		d.laneOf(testToken).connect(2)
		busy := d.send("GET", repeat("/channels/1", 20)...)
		synctest.Wait()
		d.mustDo("GET", "/channels/2")
		if d.elapsed() > second {
			t.Errorf("waited %s", d.elapsed())
		}
		d.allowed(busy)
	})
}

func TestNothingIsLostUnderLoad(t *testing.T) {
	// Routes that share buckets, answers in any order, random 429 and cancellations.
	answer := func(w http.ResponseWriter, r received, n int) {
		time.Sleep(time.Duration(n*7919%300) * time.Millisecond)
		switch {
		case n%17 == 0:
			replyLimited(w, []string{"user", "shared", "global"}[n%3], 0.3)
		case n%23 == 0:
			w.WriteHeader(502)
		default:
			limits(w, fmt.Sprintf("bucket%d", len(r.URL.Path)%2), 4, n%4, 0.5)
			w.WriteHeader(204)
		}
	}
	withDiscord(t, answer, func(d *discord) {
		var group sync.WaitGroup
		for i := range 600 {
			group.Go(func() {
				time.Sleep(time.Duration(i) * time.Millisecond)
				ctx := d.t.Context()
				if i%5 == 0 {
					limited, cancel := context.WithTimeout(ctx, time.Duration(i)*time.Millisecond)
					defer cancel()
					ctx = limited
				}
				path := fmt.Sprintf("/channels/%d/%s", i%3, strings.Repeat("x", i%4+1))
				_, err := d.Do(ctx, testToken, Request{Method: "GET", Path: path})
				if err != nil && ctx.Err() == nil {
					t.Error(err)
				}
			})
		}
		group.Wait()
		synctest.Wait()
		l := d.laneOf(testToken)
		if len(l.line) != 0 {
			t.Errorf("%d buckets still in line", len(l.line))
		}
		for key, b := range l.buckets {
			if len(b.queue)+len(b.flying)+b.writing != 0 || b.waiting {
				t.Errorf("%s is not empty: %+v", key, b)
			}
		}
	})
}

func TestIdleBucketsAreForgotten(t *testing.T) {
	answer := func(w http.ResponseWriter, r received, _ int) {
		limits(w, "a", 5, 4, 5)
		w.WriteHeader(204)
	}
	withDiscord(t, answer, func(d *discord) {
		for i := range 100 {
			d.mustDo("GET", fmt.Sprintf("/channels/%d", i))
		}
		time.Sleep(sweepInterval)
		d.mustDo("GET", "/channels/1")
		if count := len(d.laneOf(testToken).buckets); count != 1 {
			t.Errorf("%d buckets", count)
		}
	})
}

func TestRouteNames(t *testing.T) {
	const token = interactionPrefix + "MQ"
	for path, want := range map[string]route{
		"/channels/1/messages/2":             {name: "GET /channels/:id/messages/:id", major: "channels/1"},
		"/guilds/1/members/2/roles/3":        {name: "GET /guilds/:id/members/:id/roles/:id", major: "guilds/1"},
		"/guilds/templates/abc":              {name: "GET /guilds/templates/:id"},
		"/invites/abc":                       {name: "GET /invites/:id"},
		"/oauth2/applications/@me":           {name: "GET /oauth2/applications/@me"},
		"/applications/1/guilds/2/commands":  {name: "GET /applications/:id/guilds/:id/commands"},
		"/channels/1/messages/2/reactions/a": {name: "GET /channels/:id/messages/:id/reactions/:id", major: "channels/1"},
		"/webhooks/1":                        {name: "GET /webhooks/:id", major: "webhooks/1", webhook: "webhooks/1"},
		"/webhooks/1/abc/messages/@original": {
			name: "GET /webhooks/:id/:id/messages/@original", major: "webhooks/1/abc",
			webhook: "webhooks/1/abc", anonymous: true,
		},
		"/webhooks/1/" + token: {
			name: "GET /webhooks/:id/:id", major: "webhooks/1/" + token,
			webhook: "webhooks/1/" + token, anonymous: true, interaction: true, exempt: true,
		},
		"/interactions/1/abc/callback": {
			name: "GET /interactions/:id/:id/callback", major: "interactions/1/abc", anonymous: true, exempt: true,
		},
	} {
		segments, err := splitPath(path)
		if err != nil {
			t.Fatal(err)
		}
		if got := parseRoute("GET", segments, botIDOf(testToken)); got != want {
			t.Errorf("%s: got %+v, want %+v", path, got, want)
		}
	}
}
