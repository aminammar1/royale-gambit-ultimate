package sites

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestLichessFlagsInOneRequest(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if r.Method != http.MethodPost || r.URL.Path != "/api/users" || string(body) != "Alice,bob,closed" {
			t.Errorf("%s %s %q", r.Method, r.URL.Path, body)
		}
		_, _ = w.Write([]byte(`[{"id":"alice","profile":{"flag":"GB-ENG"}},{"id":"bob"}]`))
	}))
	defer srv.Close()
	got, err := (&Lichess{Base: srv.URL}).Flags(context.Background(), []string{"Alice", "bob", "closed"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 3 || got["alice"] != "GB-ENG" || got["bob"] != "" || got["closed"] != "" {
		t.Fatalf("%v", got)
	}
}

func TestChessComCountry(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/pub/player/hikaru" {
			_, _ = w.Write([]byte(`{"country":"https://api.chess.com/pub/country/US"}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()
	cc := &ChessCom{Base: srv.URL}
	if got, err := cc.Country(context.Background(), "Hikaru"); err != nil || got != "US" {
		t.Fatalf("%q %v", got, err)
	}
	if got, err := cc.Country(context.Background(), "gone"); err != nil || got != "" {
		t.Fatalf("unknown: %q %v", got, err)
	}
}
