package gateway

import (
	"fmt"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
	"github.com/coder/websocket"
)

func TestRestartedBotFindsItsSession(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		first, peer := s.connected()
		first.leave()
		for sequence := range 1005 {
			peer.event(sequence+2, "MISSED", fmt.Sprint(sequence))
		}
		synctest.Wait()

		second := s.bot()
		began := time.Now()
		got := string(second.succeed(second.request("gateway.connect", connectParams)))
		if want := `{"user":{"id":"42"},"applicationId":"43","shardCount":1,"dropped":5}`; got != want {
			t.Fatalf("got %s, want %s", got, want)
		}
		if time.Since(began) != 0 {
			t.Fatalf("answered after %v", time.Since(began))
		}
		if got := second.expectEvent("MISSED"); got != "5" {
			t.Fatalf("the first event is %s", got)
		}
		s.discord.none(30 * time.Second)
	})
}

func TestRestartedBotChangesItsPresence(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		first, peer := s.connected()
		first.leave()
		second := s.bot()
		second.succeed(second.request("gateway.connect", `{"token":"token","intents":513,"presence":{"status":"idle"}}`))
		if got := string(peer.expect(opPresence).Data); got != `{"status":"idle"}` {
			t.Fatalf("got %s", got)
		}
	})
}

func TestOtherOptionsStartANewSession(t *testing.T) {
	for name, params := range map[string]string{
		"token":   `{"token":"other","intents":513}`,
		"intents": `{"token":"token","intents":1}`,
	} {
		t.Run(name, func(t *testing.T) {
			onStage(t, func(t *testing.T, s *stage) {
				first, peer := s.connected()
				first.leave()
				second := s.bot()
				id := second.request("gateway.connect", params)
				if code := peer.expectClose(); code != websocket.StatusNormalClosure {
					t.Fatalf("close code %d", code)
				}
				s.discord.expectIdentify()
				second.succeed(id)
				second.expectEvent("READY")
			})
		})
	}
}

func TestBotThatLeavesCancelsItsConnection(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		// While it waits for READY.
		bot := s.bot()
		bot.request("gateway.connect", connectParams)
		peer := s.discord.next()
		peer.hello()
		peer.expect(opIdentify)
		bot.leave()
		if code := peer.expectClose(); code != websocket.StatusNormalClosure {
			t.Fatalf("close code %d", code)
		}

		// While it waits for the quota.
		s.discord.remaining.Store(0)
		bot = s.bot()
		id := bot.request("gateway.connect", connectParams)
		time.Sleep(time.Minute)
		bot.write(socket.KindCancel, id, "")
		s.discord.none(47 * time.Hour)
	})
}

func TestNextBotKeepsTheConnectionInProgress(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		first := s.bot()
		id := first.request("gateway.connect", connectParams)
		peer := s.discord.next()
		second := s.bot()
		secondID := second.request("gateway.connect", connectParams)
		first.fail(id, codeFailed)
		first.succeed(first.request("gateway.disconnect", "null"))
		first.leave()
		peer.hello()
		peer.expect(opIdentify)
		peer.ready()
		second.succeed(secondID)
		second.expectEvent("READY")
		peer.event(2, "ANY", "{}")
		second.expectEvent("ANY")
	})
}

func TestReplacedBotLosesControl(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		first, peer := s.connected()
		second := s.bot()
		second.succeed(second.request("gateway.connect", connectParams))
		first.fail(first.command(opPresence, "{}"), codeFailed)
		first.succeed(first.request("gateway.detach", "null"))
		first.succeed(first.request("gateway.disconnect", "null"))
		peer.event(2, "ANY", "{}")
		second.expectEvent("ANY")
		if len(first.events) != 0 {
			t.Fatal("the replaced bot still gets events")
		}
	})
}

func TestDetachThenDisconnect(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		bot.succeed(bot.request("gateway.detach", "null"))
		peer.event(2, "ANY", "{}")
		synctest.Wait()
		if len(bot.events) != 0 {
			t.Fatal("a detached bot still gets events")
		}
		bot.fail(bot.command(opPresence, "{}"), codeFailed)
		bot.succeed(bot.request("gateway.connect", connectParams))
		bot.expectEvent("ANY")

		peer.event(3, "LAST", "{}")
		bot.expectEvent("LAST")
		bot.succeed(bot.request("gateway.disconnect", "null"))
		if code := peer.expectClose(); code != websocket.StatusNormalClosure {
			t.Fatalf("close code %d", code)
		}
		bot.fail(bot.command(opPresence, "{}"), codeFailed)
		id := bot.request("gateway.connect", connectParams)
		s.discord.expectIdentify()
		bot.succeed(id)
	})
}

func TestSessionWithoutBotCanBeEnded(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		first := s.bot()
		first.succeed(first.request("gateway.disconnect", "null"))
		first, peer := s.connected()
		first.succeed(first.request("gateway.detach", "null"))
		first.leave()
		second := s.bot()
		second.succeed(second.request("gateway.disconnect", "null"))
		if code := peer.expectClose(); code != websocket.StatusNormalClosure {
			t.Fatalf("close code %d", code)
		}
	})
}

func TestInvalidConnectOptions(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot := s.bot()
		for _, params := range []string{`null`, `{"intents":1}`, `{"token":"token","intents":-1}`, `{"token":"token","intents":"1"}`} {
			bot.fail(bot.request("gateway.connect", params), codeFailed)
		}
		large := fmt.Sprintf(`{"token":"token","intents":1,"presence":{"status":%q}}`, strings.Repeat("a", maxPayload))
		bot.fail(bot.request("gateway.connect", large), codeInvalid)

		id := bot.request("gateway.connect", `{"token":"token","intents":1,"presence":{"status":1}}`)
		peer := s.discord.next()
		peer.hello()
		peer.expect(opIdentify)
		peer.close(4002)
		if got := bot.fail(id, codeFailed); !strings.Contains(got, "presence") {
			t.Fatalf("got %s", got)
		}
	})
}

func TestSlowBotDoesNotDelayHeartbeats(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		bot.leave()
		// The pipe has no buffer: the first event is stuck until the bot is considered dead.
		slow := s.silentBot()
		slow.request("gateway.connect", connectParams)
		if kind, _, _ := slow.read(); kind != socket.KindResponse {
			t.Fatalf("got kind %d", kind)
		}
		for sequence := range 3000 {
			peer.event(sequence+2, "GUILD_CREATE", "{}")
		}
		last := time.Now()
		for range 5 {
			beat := <-peer.received
			if waited := beat.at.Sub(last); beat.Op != opHeartbeat || waited > heartbeatInterval {
				t.Fatalf("got opcode %d after %v", beat.Op, waited)
			}
			last = beat.at
			peer.send(`{"op":11}`)
		}
	})
}
