package socket

import (
	"net"
	"os/user"

	"github.com/Microsoft/go-winio"
)

// Listen opens a named pipe, such as \\.\pipe\glyria, that only the current user can use.
func Listen(path string) (net.Listener, error) {
	current, err := user.Current()
	if err != nil {
		return nil, err
	}
	// On Windows, Uid is the security identifier of the user.
	return winio.ListenPipe(path, &winio.PipeConfig{
		SecurityDescriptor: "D:P(A;;GA;;;" + current.Uid + ")",
	})
}
