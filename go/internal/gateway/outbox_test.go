package gateway

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Kiki344r/glyria.js/go/internal/socket"
)

func TestCommands(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		for _, op := range []int{3, 4, 8, 31, 43} {
			id := bot.command(op, `{"guild_id":"18446744073709551615"}`)
			if got := string(peer.expect(op).Data); got != `{"guild_id":"18446744073709551615"}` {
				t.Fatalf("got %s", got)
			}
			if got := bot.succeed(id); len(got) != 0 {
				t.Fatalf("got the result %s", got)
			}
		}
		for _, op := range []int{0, 1, 2, 6, 7, 99} {
			bot.fail(bot.command(op, "{}"), codeInvalid)
		}
		bot.fail(bot.command(opPresence, "null"), codeInvalid)
		bot.fail(bot.request("gateway.send", `{"shardId":1,"command":{"op":3,"d":{}}}`), codeInvalid)

		// The limit is in bytes, and counts the whole payload.
		empty := len(`{"op":3,"d":{"a":""}}`)
		fits := fmt.Sprintf(`{"a":"%sé"}`, strings.Repeat("a", maxPayload-empty-2))
		id := bot.command(opPresence, fits)
		peer.expect(opPresence)
		bot.succeed(id)
		bot.fail(bot.command(opPresence, strings.Replace(fits, "é", "éa", 1)), codeInvalid)
	})
}

func TestSendLimit(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		began := time.Now()
		for index := range 250 {
			bot.command(opMembers, fmt.Sprint(index))
		}
		// Every payload counts for Discord, whatever its opcode.
		var sent []time.Time
		for commands := 0; commands < 250; {
			received := <-peer.received
			sent = append(sent, received.at)
			if received.Op == opHeartbeat {
				peer.send(`{"op":11}`)
				continue
			}
			if string(received.Data) != fmt.Sprint(commands) {
				t.Fatalf("got command %s instead of %d", received.Data, commands)
			}
			commands++
		}
		for index := 120; index < len(sent); index++ {
			if window := sent[index].Sub(sent[index-120]); window <= time.Minute {
				t.Fatalf("121 payloads in %v", window)
			}
		}
		if total := time.Since(began); total != 2*commandWindow {
			t.Fatalf("sent in %v", total)
		}
		for range 250 {
			if received := <-bot.answers; received.failed {
				t.Fatalf("a command failed: %s", received.body)
			}
		}
	})
}

func TestCommandsWaitForTheSession(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		peer.send(`{"op":7}`)
		peer.expectClose()
		cancelled := bot.command(opVoiceState, `{"cancelled":true}`)
		bot.write(socket.KindCancel, cancelled, "")
		id := bot.command(opVoiceState, `{"cancelled":false}`)
		peer = s.discord.expectResume(1)
		if got := string(peer.expect(opVoiceState).Data); got != `{"cancelled":false}` {
			t.Fatalf("got %s", got)
		}
		bot.succeed(id)
	})
}

func TestLastPresenceIsKept(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, peer := s.connected()
		id := bot.command(opPresence, `{"status":"idle"}`)
		peer.expect(opPresence)
		bot.succeed(id)
		peer.close(4009)
		peer = s.discord.next()
		peer.hello()
		if got := string(peer.expect(opIdentify).Data); !strings.Contains(got, `"presence":{"status":"idle"}`) {
			t.Fatalf("got %s", got)
		}
		peer.ready()

		// A presence can fit in its own payload, but not in an identify.
		large := fmt.Sprintf(`{"status":%q}`, strings.Repeat("a", maxPayload-50))
		id = bot.command(opPresence, large)
		peer.expect(opPresence)
		bot.succeed(id)
		peer.close(4009)
		peer = s.discord.next()
		peer.hello()
		if got := string(peer.expect(opIdentify).Data); strings.Contains(got, "presence") {
			t.Fatalf("got %s", got)
		}
		peer.ready()
		if got := string(peer.expect(opPresence).Data); got != large {
			t.Fatalf("got %s", got)
		}

		// Discord refuses the presence it accepted before: go on without it.
		peer.close(4009)
		peer = s.discord.next()
		peer.hello()
		peer.expect(opIdentify)
		peer.close(4002)
		peer = s.discord.open()
		peer.event(2, "ANY", "{}")
	})
}

func TestCommandIsSentAgainAfterAFailure(t *testing.T) {
	onStage(t, func(t *testing.T, s *stage) {
		bot, _ := s.connected()
		s.discord.network.stuck.Store(true)
		id := bot.command(opVoiceState, `{"guild_id":"1"}`)
		time.Sleep(writeTimeout / 2)
		s.discord.network.stuck.Store(false)
		s.discord.expectResume(1).expect(opVoiceState)
		bot.succeed(id)
	})
}
