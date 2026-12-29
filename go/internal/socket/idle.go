package socket

import (
	"sync"
	"time"
)

// idleWatch calls expire once there has been no connection for the timeout.
type idleWatch struct {
	timeout time.Duration
	timer   *time.Timer

	mu    sync.Mutex
	count int
	since time.Time
}

func watchIdle(timeout time.Duration, expire func()) *idleWatch {
	watch := &idleWatch{timeout: timeout, since: time.Now()}
	if timeout > 0 {
		// The lock keeps the callback from running before the timer is stored.
		watch.mu.Lock()
		defer watch.mu.Unlock()
		watch.timer = time.AfterFunc(timeout, func() {
			watch.mu.Lock()
			defer watch.mu.Unlock()
			// A bot may have come while the timer fired.
			if watch.count == 0 && time.Since(watch.since) >= timeout {
				expire()
			}
		})
	}
	return watch
}

func (w *idleWatch) connected() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.count++
	if w.timer != nil {
		w.timer.Stop()
	}
}

func (w *idleWatch) left() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.count--
	if w.count == 0 && w.timer != nil {
		w.since = time.Now()
		w.timer.Reset(w.timeout)
	}
}

func (w *idleWatch) stop() {
	if w.timer != nil {
		w.timer.Stop()
	}
}
