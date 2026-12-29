package events

import (
	"errors"
	"slices"
	"strconv"
	"testing"
	"testing/synctest"
	"time"
)

type bot struct{ names []string }

func (b *bot) receive(event Event) error { b.names = append(b.names, event.Name); return nil }

func (b *bot) expect(t *testing.T, names ...string) {
	t.Helper()
	synctest.Wait()
	if !slices.Equal(b.names, names) {
		t.Fatalf("got %v, want %v", b.names, names)
	}
}

func TestEventsWaitForTheNextBot(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		queue := NewQueue()
		first, second := &bot{}, &bot{}
		_, detach := queue.Attach(first.receive)
		queue.Push(Event{Name: "A"})
		first.expect(t, "A")
		detach()
		queue.Push(Event{Name: "B"})
		queue.Push(Event{Name: "C"})
		dropped, detachSecond := queue.Attach(second.receive)
		detach() // the first bot must not detach the second
		queue.Push(Event{Name: "D"})
		second.expect(t, "B", "C", "D")
		first.expect(t, "A")
		if dropped != 0 {
			t.Fatalf("dropped %d", dropped)
		}
		detachSecond()
	})
}

func TestOldEventsAreDropped(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		queue := NewQueue()
		queue.Push(Event{Name: "OLD"})
		time.Sleep(maxAge - interactionLifetime)
		queue.Push(Event{Name: "INTERACTION_CREATE"})
		queue.Push(Event{Name: "RECENT"})
		time.Sleep(interactionLifetime + time.Millisecond)
		queue.Push(Event{Name: "INTERACTION_CREATE"})
		receiver := &bot{}
		dropped, detach := queue.Attach(receiver.receive)
		receiver.expect(t, "RECENT", "INTERACTION_CREATE")
		if dropped != 1 {
			t.Fatalf("dropped %d", dropped)
		}
		detach()
		if dropped, detach = queue.Attach(receiver.receive); dropped != 1 {
			t.Fatalf("the expired interaction was not counted: %d", dropped)
		}
		detach()
	})
}

func TestOnlyTheLastEventsAreKept(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		queue := NewQueue()
		for i := range maxWaiting + 5 {
			queue.Push(Event{Name: strconv.Itoa(i)})
		}
		receiver := &bot{}
		dropped, detach := queue.Attach(receiver.receive)
		synctest.Wait()
		if dropped != 5 || len(receiver.names) != maxWaiting || receiver.names[0] != "5" {
			t.Fatalf("dropped %d, received %d from %s", dropped, len(receiver.names), receiver.names[0])
		}
		detach()
	})
}

func TestSlowBotLosesNothing(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		queue := NewQueue()
		count := 0
		_, detach := queue.Attach(func(Event) error { time.Sleep(time.Second); count++; return nil })
		for range maxWaiting * 2 {
			queue.Push(Event{Name: "GUILD_CREATE"})
		}
		time.Sleep(maxWaiting * 2 * time.Second)
		synctest.Wait()
		if count != maxWaiting*2 {
			t.Fatalf("received %d", count)
		}
		detach()
	})
}

func TestFailedDeliveryIsKept(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		queue := NewQueue()
		queue.Push(Event{Name: "A"})
		queue.Attach(func(Event) error { return errors.New("gone") })
		synctest.Wait()
		receiver := &bot{}
		_, detach := queue.Attach(receiver.receive)
		receiver.expect(t, "A")
		detach()
	})
}
