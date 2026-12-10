package httpx

import (
	"context"
	"errors"
	"io"
	"net/http"
	"sync/atomic"
)

type overKey struct{}

type cappedBody struct {
	io.ReadCloser
	over *atomic.Bool
}

func (b cappedBody) Read(p []byte) (int, error) {
	n, err := b.ReadCloser.Read(p)
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		b.over.Store(true)
	}
	return n, err
}

// CapBody cuts r's body at limit bytes. The proxy wraps a read error in its own, so the cut
// is also recorded on the request, for BodyTooLarge to read.
func CapBody(w http.ResponseWriter, r *http.Request, limit int64) *http.Request {
	over := new(atomic.Bool)
	r = r.WithContext(context.WithValue(r.Context(), overKey{}, over))
	r.Body = cappedBody{http.MaxBytesReader(w, r.Body, limit), over}
	return r
}

// BodyTooLarge says whether CapBody cut r's body.
func BodyTooLarge(r *http.Request) bool {
	over, _ := r.Context().Value(overKey{}).(*atomic.Bool)
	return over != nil && over.Load()
}
