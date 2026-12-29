//go:build !windows

package socket

import (
	"net"
	"os"
	"path/filepath"
	"testing"
)

func TestListen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s")
	first, err := Listen(path)
	if err != nil {
		t.Fatal(err)
	}
	if info, err := os.Stat(path); err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("got %v, %v", info.Mode(), err)
	}
	if _, err := Listen(path); err == nil {
		t.Fatal("a socket in use was replaced")
	}

	// A crash leaves the file behind.
	first.(*lockedListener).SetUnlinkOnClose(false)
	_ = first.Close()
	second, err := Listen(path)
	if err != nil {
		t.Fatal(err)
	}
	_ = second.Close()
}

// Without the lock, both could replace the same stale socket and listen.
func TestListenStartsOnlyOnce(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s")
	for range 50 {
		stale, err := Listen(path)
		if err != nil {
			t.Fatal(err)
		}
		stale.(*lockedListener).SetUnlinkOnClose(false)
		_ = stale.Close()

		results := make(chan net.Listener, 4)
		for range cap(results) {
			go func() {
				listener, _ := Listen(path)
				results <- listener
			}()
		}
		var winners []net.Listener
		for range cap(results) {
			if listener := <-results; listener != nil {
				winners = append(winners, listener)
			}
		}
		if len(winners) != 1 {
			t.Fatalf("%d processes are listening", len(winners))
		}
		_ = winners[0].Close()
	}
}

func TestListenKeepsOtherFiles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s")
	if err := os.WriteFile(path, []byte("data"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Listen(path); err == nil {
		t.Fatal("a regular file was replaced")
	}
	if data, _ := os.ReadFile(path); string(data) != "data" {
		t.Fatal("the file changed")
	}
}
