//go:build !windows

package socket

import (
	"errors"
	"fmt"
	"io/fs"
	"net"
	"os"
	"syscall"
	"time"
)

// Listen opens a Unix socket that only the current user can use. A socket left by a process that
// crashed is replaced. Call it at startup: it changes the umask of the process for a moment.
//
// The listener holds a lock on path + ".lock", so that two processes starting at the same time
// cannot both replace a stale socket.
func Listen(path string) (net.Listener, error) {
	lock, err := acquire(path)
	if err != nil {
		return nil, err
	}
	listener, err := listen(path)
	if err != nil {
		_ = lock.Close()
		return nil, err
	}
	return &lockedListener{listener, lock}, nil
}

type lockedListener struct {
	*net.UnixListener
	lock *os.File
}

// Close removes the socket, then lets another process listen.
func (l *lockedListener) Close() error {
	return errors.Join(l.UnixListener.Close(), l.lock.Close())
}

// acquire takes the lock of a socket. The system releases it if the process dies. The file is never
// removed: another process could then lock a second file at the same path.
func acquire(path string) (*os.File, error) {
	file, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(file.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		_ = file.Close()
		return nil, fmt.Errorf("%s is already used by another process: %w", path, err)
	}
	return file, nil
}

func listen(path string) (*net.UnixListener, error) {
	if err := removeStale(path); err != nil {
		return nil, err
	}
	previous := syscall.Umask(0o177)
	defer syscall.Umask(previous)
	return net.ListenUnix("unix", &net.UnixAddr{Name: path, Net: "unix"})
}

func removeStale(path string) error {
	info, err := os.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if info.Mode().Type() != fs.ModeSocket {
		return fmt.Errorf("%s exists and is not a socket", path)
	}
	conn, err := net.DialTimeout("unix", path, time.Second)
	if err == nil {
		_ = conn.Close()
		return fmt.Errorf("%s is already used by another process", path)
	}
	if !errors.Is(err, syscall.ECONNREFUSED) {
		return err
	}
	return os.Remove(path)
}
