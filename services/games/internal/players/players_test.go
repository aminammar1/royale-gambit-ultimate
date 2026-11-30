package players_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/players"
)

type memCache struct {
	mu sync.Mutex
	m  map[string][]byte
}

func (c *memCache) Get(_ context.Context, k string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	v, ok := c.m[k]
	return v, ok
}

func (c *memCache) Set(_ context.Context, k string, v []byte, _ time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.m[k] = v
}

var webp = []byte("RIFF\x00\x00\x00\x00WEBPVP8 fake")

// sites stands in for Lichess, Chess.com and their image hosts; calls counts the requests.
func sites(t *testing.T, calls *int) (*httptest.Server, *players.Directory) {
	t.Helper()
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*calls++
		switch r.URL.Path {
		case "/api/fide/player":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{"id": 1503014, "name": "Carlsen, Magnus", "title": "GM", "federation": "NOR", "standard": 2823,
					"photo": map[string]any{"small": srv.URL + "/img/s.webp", "medium": srv.URL + "/img/m.webp", "credit": "Someone"}},
				{"id": 1502832, "name": "Carlsen, Henrik"},
			})
		case "/api/fide/player/1503014":
			_ = json.NewEncoder(w).Encode(map[string]any{"id": 1503014, "name": "Carlsen, Magnus",
				"photo": map[string]any{"small": srv.URL + "/img/s.webp", "medium": srv.URL + "/img/m.webp", "credit": "Someone"}})
		case "/api/fide/player/7":
			_ = json.NewEncoder(w).Encode(map[string]any{"id": 7, "name": "No Photo",
				"photo": map[string]any{"small": "https://evil.example/x.webp"}})
		case "/pub/player/hikaru":
			_ = json.NewEncoder(w).Encode(map[string]any{"avatar": srv.URL + "/img/h.jpg"})
		case "/img/s.webp", "/img/m.webp":
			w.Header().Set("Content-Type", "image/webp")
			_, _ = w.Write(webp)
		case "/img/h.jpg":
			w.Header().Set("Content-Type", "image/jpeg")
			_, _ = w.Write([]byte("\xff\xd8\xff jpeg"))
		default:
			http.NotFound(w, r)
		}
	}))
	u, _ := url.Parse(srv.URL)
	return srv, &players.Directory{Lichess: srv.URL, ChessCom: srv.URL, UserAgent: "test",
		Cache: &memCache{m: map[string][]byte{}}, ImageHosts: map[string]bool{u.Host: true}}
}

func TestSearchFideKeepsThePhotoCreditNotItsAddress(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	found, err := d.SearchFide(context.Background(), "carlsen")
	if err != nil || len(found) != 2 {
		t.Fatalf("%v %+v", err, found)
	}
	b, _ := json.Marshal(found[0])
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	if m["id"] != "1503014" || m["photo"].(map[string]any)["credit"] != "Someone" {
		t.Errorf("first %s", b)
	}
	if _, has := m["photo"].(map[string]any)["small"]; has {
		t.Errorf("the photo's address reached the answer: %s", b)
	}
	if found[1].Photo != nil {
		t.Errorf("a photo for a player without one")
	}
	before := calls
	if _, err := d.SearchFide(context.Background(), "carlsen"); err != nil || calls != before {
		t.Errorf("a second search asked again (%d calls)", calls-before)
	}
}

func TestFidePhotoIsFetchedOnceThenCached(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	img, err := d.FidePhoto(context.Background(), "1503014", "small")
	if err != nil || img.Type != "image/webp" || string(img.Bytes) != string(webp) {
		t.Fatalf("%v %q", err, img.Type)
	}
	before := calls
	if _, err := d.FidePhoto(context.Background(), "1503014", "small"); err != nil || calls != before {
		t.Errorf("asked again: %d calls, %v", calls-before, err)
	}
}

func TestPhotosComeOnlyFromTheSitesImageHosts(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	if _, err := d.FidePhoto(context.Background(), "7", "small"); !errors.Is(err, players.ErrNotFound) {
		t.Fatalf("want ErrNotFound for an image elsewhere, got %v", err)
	}
	for _, id := range []string{"../x", "12a", ""} {
		if _, err := d.Fide(context.Background(), id); !errors.Is(err, players.ErrNotFound) {
			t.Errorf("%q: %v", id, err)
		}
	}
}

func TestChessComAvatar(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	img, err := d.ChessComAvatar(context.Background(), "Hikaru")
	if err != nil || img.Type != "image/jpeg" {
		t.Fatalf("%v %q", err, img.Type)
	}
	if _, err := d.ChessComAvatar(context.Background(), "nobody"); !errors.Is(err, players.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
	if _, err := d.ChessComAvatar(context.Background(), "a/../b"); !errors.Is(err, players.ErrNotFound) {
		t.Errorf("bad name: %v", err)
	}
}

func TestAPictureIsNotFetchedFromWhereARedirectPoints(t *testing.T) {
	elsewhere := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		t.Error("followed a redirect off the sites")
		_, _ = w.Write(webp)
	}))
	defer elsewhere.Close()
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	redirecting := httptest.NewServer(http.RedirectHandler(elsewhere.URL+"/x.webp", http.StatusFound))
	defer redirecting.Close()
	u, _ := url.Parse(redirecting.URL)
	d.ImageHosts[u.Host] = true
	if _, err := d.ChessComAvatar(context.Background(), "hikaru"); err != nil {
		t.Fatal(err) // the account's own picture, for comparison
	}
	if _, err := d.FidePhoto(context.Background(), "1503014", "small"); err != nil {
		t.Fatal(err)
	}
	d2 := *d
	d2.Lichess = redirecting.URL // the directory itself answers with a redirect off the sites
	if _, err := d2.Fide(context.Background(), "99"); !errors.Is(err, players.ErrUnavailable) {
		t.Fatalf("want ErrUnavailable, got %v", err)
	}
}
