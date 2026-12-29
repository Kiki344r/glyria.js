package gateway

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/coder/websocket"
)

func TestConnect(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot := s.bot()
		id := bot.request("gateway.connect", `{"token":"token","intents":513,"presence":{"status":"dnd"}}`)
		peer := s.discord.next()
		if got := peer.query.Encode(); got != "compress=zlib-stream&encoding=json&v=10" || peer.host != "main.test" {
			t.Fatalf("connected to %s with %s", peer.host, got)
		}
		if peer.agent != "DiscordBot (https://js.glyria.app, 2.0.0)" {
			t.Fatalf("user agent %q", peer.agent)
		}
		peer.hello()
		identify := string(peer.expect(opIdentify).Data)
		for _, want := range []string{
			`"token":"token"`, `"intents":513`, `"browser":"glyria.js"`, `"device":"glyria.js"`, `"os":"`,
			`"shard":[0,1]`, `"presence":{"status":"dnd"}`,
		} {
			if !strings.Contains(identify, want) {
				t.Errorf("%s is missing in %s", want, identify)
			}
		}
		peer.ready()
		want := `{"user":{"id":"42"},"applicationId":"43","shardCount":1,"dropped":0}`
		if got := string(bot.succeed(id)); got != want {
			t.Fatalf("got %s, want %s", got, want)
		}
		bot.expectEvent("READY")
	})
}

func TestEventsPassUntouched(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		// This ID does not fit in a JavaScript number.
		data := `{"id": 18446744073709551615, "text":"</é🎉>"}`
		peer.event(2, "NOT_DOCUMENTED_YET", data)
		if got := bot.expectEvent("NOT_DOCUMENTED_YET"); got != data {
			t.Fatalf("got %s, want %s", got, data)
		}
		peer.send(`{"op":99,"d":{}}`)
		peer.event(3, "NO_DATA", "null")
		if got := bot.expectEvent("NO_DATA"); got != "null" {
			t.Fatalf("got %s", got)
		}
	})
}

func TestCompressedStream(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		// A payload can be split over several messages, and a message can hold several payloads.
		body := peer.compress(`{"op":0,"d":{"part":1},"s":2,"t":"SPLIT"}`)
		peer.write(body[:3])
		time.Sleep(time.Second)
		peer.write(body[3:])
		bot.expectEvent("SPLIT")
		first := peer.compress(`{"op":0,"d":1,"s":3,"t":"FIRST"}`)
		peer.write(append(first, peer.compress(`{"op":0,"d":2,"s":4,"t":"SECOND"}`)...))
		bot.expectEvent("FIRST")
		bot.expectEvent("SECOND")

		large := `"` + strings.Repeat("0123456789abcdef", 1<<18) + `"`
		peer.event(5, "GUILD_CREATE", large)
		if got := bot.expectEvent("GUILD_CREATE"); got != large {
			t.Fatalf("got %d bytes, want %d", len(got), len(large))
		}

		// Each connection has its own stream.
		peer.close(0)
		peer = s.discord.expectResume(5)
		bot.expectEvent("RESUMED")
		peer.event(7, "AFTER", "{}")
		bot.expectEvent("AFTER")
	})
}

func TestHeartbeats(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot := s.bot()
		bot.request("gateway.connect", connectParams)
		peer := s.discord.next()
		began := time.Now()
		peer.hello()
		if identify := <-peer.received; identify.Op != opIdentify {
			t.Fatalf("got opcode %d", identify.Op)
		}
		first := <-peer.received
		if first.Op != opHeartbeat || string(first.Data) != "null" || first.at.Sub(began) >= heartbeatInterval {
			t.Fatalf("got opcode %d (%s) after %v", first.Op, first.Data, first.at.Sub(began))
		}
		peer.send(`{"op":11}`)
		peer.ready()
		peer.event(7, "ANY", "{}")

		// Discord asks for one just before the interval ends, and acknowledges both late.
		time.Sleep(heartbeatInterval - time.Millisecond)
		peer.send(`{"op":1,"d":null}`)
		asked, next := <-peer.received, <-peer.received
		if string(asked.Data) != "7" || asked.at.Sub(first.at) != heartbeatInterval-time.Millisecond {
			t.Fatalf("got %s after %v", asked.Data, asked.at.Sub(first.at))
		}
		if next.at.Sub(first.at) != heartbeatInterval {
			t.Fatalf("second heartbeat after %v", next.at.Sub(first.at))
		}
		peer.send(`{"op":11}`)
		if third := <-peer.received; third.at.Sub(next.at) != heartbeatInterval {
			t.Fatalf("third heartbeat after %v", third.at.Sub(next.at))
		}
	})
}

func TestMissingACK(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		_, peer := s.connected()
		first := <-peer.received
		code := peer.expectClose()
		if waited := time.Since(first.at); waited != heartbeatInterval {
			t.Fatalf("closed after %v", waited)
		}
		if code == websocket.StatusNormalClosure || code == websocket.StatusGoingAway {
			t.Fatalf("close code %d ends the session", code)
		}
		s.discord.expectResume(1)
	})
}

func TestSilentDiscord(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		s.bot().request("gateway.connect", connectParams)
		began := time.Now()
		s.discord.next().expectClose()
		if waited := time.Since(began); waited != helloTimeout {
			t.Fatalf("closed after %v", waited)
		}
		s.discord.expectIdentify()
	})
}

func TestReconnect(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		peer.event(2, "BEFORE", "{}")
		bot.expectEvent("BEFORE")
		peer.send(`{"op":7,"d":null}`)
		if code := peer.expectClose(); code != closeToResume {
			t.Fatalf("close code %d", code)
		}
		peer = s.discord.next()
		if got := peer.query.Encode(); got != "compress=zlib-stream&encoding=json&v=10" {
			t.Fatalf("resumed with %s", got)
		}
		peer.send(`{"op":7,"d":null}`) // even before HELLO
		peer = s.discord.next()
		if peer.host != "resume.test" {
			t.Fatalf("resumed on %s", peer.host)
		}
		peer.hello()
		peer.expect(opResume)
		// The connection is cut in the middle of the replay.
		peer.event(3, "MISSED", "{}")
		bot.expectEvent("MISSED")
		peer.close(0)
		s.discord.expectResume(3)
		bot.expectEvent("RESUMED")
		if lookups := s.discord.lookups.Load(); lookups != 1 {
			t.Fatalf("%d lookups: a resume does not need any", lookups)
		}
	})
}

func TestReconnectBeforeTheSession(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot := s.bot()
		id := bot.request("gateway.connect", connectParams)
		s.discord.next().send(`{"op":7,"d":null}`)
		s.discord.expectIdentify()
		bot.succeed(id)
	})
}

func TestInvalidSession(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		_, peer := s.connected()
		peer.send(`{"op":9,"d":true}`)
		peer = s.discord.expectResume(1)
		peer.send(`{"op":9,"d":false}`)
		peer = s.discord.expectIdentify()

		// Discord can also refuse the resume, then the identify.
		peer.close(0)
		peer = s.discord.next()
		peer.hello()
		peer.expect(opResume)
		peer.send(`{"op":9,"d":false}`)
		peer = s.discord.next()
		peer.hello()
		first := peer.expect(opIdentify)
		peer.send(`{"op":9,"d":false}`)
		peer = s.discord.next()
		peer.hello()
		if waited := peer.expect(opIdentify).at.Sub(first.at); waited < 5*time.Second {
			t.Fatalf("identified twice in %v", waited)
		}
	})
}

func TestCloseCodes(t *testing.T) {
	for _, code := range []websocket.StatusCode{0, 1000, 1001, 1005, 1011, 4000, 4001, 4002, 4003, 4005, 4006, 4008, 4999} {
		t.Run(fmt.Sprintf("%d resumes", code), func(t *testing.T) {
			onStage(t, func(t *testing.T, s *stage) {
				bot, peer := s.connected()
				peer.close(code)
				s.discord.expectResume(1)
				bot.expectEvent("RESUMED")
			})
		})
	}
	for _, code := range []websocket.StatusCode{4007, 4009} {
		t.Run(fmt.Sprintf("%d identifies", code), func(t *testing.T) {
			onStage(t, func(t *testing.T, s *stage) {
				bot, peer := s.connected()
				peer.close(code)
				s.discord.expectIdentify()
				bot.expectEvent("READY")
			})
		})
	}
	for _, code := range []websocket.StatusCode{4004, 4010, 4011, 4012, 4013, 4014} {
		want := fmt.Sprintf(`{"closeCode":%d,"shardId":0}`, code)
		t.Run(fmt.Sprintf("%d stops", code), func(t *testing.T) {
			onStage(t, func(t *testing.T, s *stage) {
				bot, peer := s.connected()
				peer.close(code)
				if got := bot.next(); got.Name != "gateway.fatal" || string(got.Data) != want {
					t.Fatalf("got %s %s", got.Name, got.Data)
				}
				bot.fail(bot.command(opPresence, `{}`), codeFailed)
				s.discord.none(24 * time.Hour)
				// The developer fixed the bot, and starts it again.
				bot = s.bot()
				id := bot.request("gateway.connect", connectParams)
				s.discord.expectIdentify()
				bot.succeed(id)
			})
		})
		t.Run(fmt.Sprintf("%d stops the start", code), func(t *testing.T) {
			onStage(t, func(t *testing.T, s *stage) {
				bot := s.bot()
				id := bot.request("gateway.connect", connectParams)
				peer := s.discord.next()
				peer.hello()
				peer.expect(opIdentify)
				peer.close(code)
				if got := bot.fail(id, codeFatal); !strings.Contains(got, want) {
					t.Fatalf("got %s", got)
				}
				s.discord.none(24 * time.Hour)
				if len(bot.events) != 0 {
					t.Fatal("the failure was told twice")
				}
			})
		})
	}
}

func TestRefusedToken(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		s.discord.refusal.Store(fmt.Errorf("lookup: %w", ErrUnauthorized))
		bot := s.bot()
		got := bot.fail(bot.request("gateway.connect", connectParams), codeFatal)
		if !strings.Contains(got, `{"closeCode":4004,"shardId":0}`) {
			t.Fatalf("got %s", got)
		}
		s.discord.none(24 * time.Hour)
	})
}

func TestStartWithoutNetwork(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		s.discord.network.offline.Store(true)
		bot := s.bot()
		if got := bot.fail(bot.request("gateway.connect", connectParams), codeFailed); !strings.Contains(got, "unreachable") {
			t.Fatalf("got %s", got)
		}
		s.discord.network.offline.Store(false)
		id := bot.request("gateway.connect", connectParams)
		s.discord.expectIdentify()
		bot.succeed(id)
	})
}

func TestOutage(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		s.discord.network.offline.Store(true)
		peer.close(0)
		time.Sleep(10 * time.Second)
		s.discord.network.offline.Store(false)
		peer = s.discord.expectResume(1)
		bot.expectWarning("3 attempts")
		bot.expectEvent("RESUMED")
		time.Sleep(stableAfter)

		// After a long outage, the session no longer exists.
		s.discord.network.offline.Store(true)
		peer.close(0)
		time.Sleep(12 * time.Hour)
		s.discord.network.offline.Store(false)
		peer = s.discord.expectIdentify()
		bot.expectWarning("3 attempts", "network is unreachable")
		bot.expectEvent("READY")

		// The next outage is a new one, unlike a connection that fails again at once.
		for _, stable := range []bool{true, false} {
			if stable {
				time.Sleep(stableAfter)
			}
			s.discord.network.offline.Store(true)
			peer.close(0)
			time.Sleep(12 * time.Hour)
			s.discord.network.offline.Store(false)
			peer = s.discord.expectIdentify()
			if stable {
				bot.expectWarning("3 attempts")
			}
			bot.expectEvent("READY")
		}

		// The problem is solved: the next bot does not hear about it.
		bot.leave()
		bot = s.bot()
		bot.succeed(bot.request("gateway.connect", connectParams))
		peer.event(2, "ANY", "{}")
		bot.expectEvent("ANY")
	})
}

func TestIdentifyQuota(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		s.discord.remaining.Store(1)
		s.discord.resetAfter = 3 * time.Hour
		bot := s.bot()
		id := bot.request("gateway.connect", connectParams)
		s.discord.none(3 * time.Hour)
		bot.expectWarning("must wait 3h0m1s, until 2000-01-01 03:00:01 UTC", "resets the token")
		s.discord.remaining.Store(1000)
		peer := s.discord.expectIdentify()
		bot.succeed(id)
		bot.expectEvent("READY")

		// Without an answer of the API, the last one is used, minus what was sent since.
		s.discord.remaining.Store(3)
		peer.close(4009)
		peer = s.discord.expectIdentify()
		s.discord.refusal.Store(errors.New("the API is down"))
		peer.close(4009)
		peer = s.discord.expectIdentify()
		bot.expectWarning("only 2 more sessions", "out of 1000")
		bot.expectEvent("READY")
		bot.expectEvent("READY")
		peer.close(4009)
		s.discord.none(2 * time.Hour)
		bot.expectWarning("must wait")

		// A restarted bot learns why nothing happens.
		bot.leave()
		bot = s.bot()
		bot.succeed(bot.request("gateway.connect", connectParams))
		bot.expectWarning("must wait")
		synctest.Wait()
		if len(bot.events) != 0 {
			t.Fatalf("got %v", <-bot.events)
		}
	})
}

func TestLowQuotaWarnsOnce(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		s.discord.remaining.Store(100)
		bot := s.bot()
		bot.request("gateway.connect", connectParams)
		peer := s.discord.expectIdentify()
		bot.expectWarning("only 99 more sessions")
		bot.expectEvent("READY")
		for _, remaining := range []int32{99, 1000, 50} {
			s.discord.remaining.Store(remaining)
			peer.close(4009)
			peer = s.discord.expectIdentify()
			if remaining == 50 {
				bot.expectWarning("only 49 more sessions")
			}
			bot.expectEvent("READY")
		}
	})
}

func TestBackoff(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		_, peer := s.connected()
		var delays []time.Duration
		for attempt := range 6 {
			peer.close(0)
			began := time.Now()
			peer = s.discord.expectResume(attempt + 1)
			delays = append(delays, time.Since(began))
		}
		for index, delay := range delays {
			longest := firstDelay << index
			if delay < longest/2 || delay > longest {
				t.Fatalf("delay %d is %v, at most %v expected", index, delay, longest)
			}
		}
		time.Sleep(stableAfter)
		peer.close(0)
		began := time.Now()
		s.discord.next()
		if time.Since(began) != 0 {
			t.Fatalf("a stable connection came back after %v", time.Since(began))
		}
	})
}

func TestCloseEndsTheSession(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		s.service.Close(t.Context())
		if code := peer.expectClose(); code != websocket.StatusNormalClosure {
			t.Fatalf("close code %d", code)
		}
		bot.fail(bot.request("gateway.connect", connectParams), codeFailed)
		synctest.Wait()
		if len(bot.events) != 0 {
			t.Fatalf("got %v", <-bot.events)
		}
	})
}

func TestCloseCodeIsFoundAfterAFailedWrite(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		conn, err := dialer{client: s.discord.client}.dial(t.Context(), "ws://main.test")
		if err != nil {
			t.Fatal(err)
		}
		connection := newConnection(nil, conn)
		go connection.read()
		peer := s.discord.next()
		go peer.close(4014)
		synctest.Wait()
		if err := connection.write([]byte("{}")); websocket.CloseStatus(err) != 4014 {
			t.Fatalf("got %v", err)
		}
	})
}
