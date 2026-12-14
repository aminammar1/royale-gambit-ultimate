package players_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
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
	var mu sync.Mutex // Accounts asks both sites at once
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		*calls++
		mu.Unlock()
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
		case "/api/fide/player/1":
			_ = json.NewEncoder(w).Encode(map[string]any{"id": 1, "name": "Someone, Norwegian", "federation": "NOR"})
		case "/api/fide/player/503":
			w.WriteHeader(http.StatusServiceUnavailable)
		case "/api/fide/player/7":
			_ = json.NewEncoder(w).Encode(map[string]any{"id": 7, "name": "No Photo",
				"photo": map[string]any{"small": "https://evil.example/x.webp"}})
		case "/pub/player/hikaru":
			_ = json.NewEncoder(w).Encode(map[string]any{"avatar": srv.URL + "/img/h.jpg", "username": "hikaru",
				"name": "Hikaru Nakamura", "title": "GM"})
		case "/api/player/autocomplete":
			if r.URL.Query().Get("term") != "hikaru" || r.URL.Query().Get("object") != "true" {
				_ = json.NewEncoder(w).Encode(map[string]any{"result": []any{}})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"result": []map[string]any{
				{"id": "hikaru5", "name": "hikaru5"},
				{"id": "hikarufan", "name": "HikaruFan", "title": "BOT"},
				{"id": "hikarub", "name": "HikaruB", "title": "IM"},
				{"id": "hikaru", "name": "Hikaru"},
				{"id": "bad/name", "name": "bad/name"},
			}})
		case "/api/user/drnyk":
			_ = json.NewEncoder(w).Encode(map[string]any{"id": "drnyk", "username": "DrNyk", "perfs": map[string]any{
				"bullet":    map[string]any{"games": 900, "rating": 3201, "rd": 45, "prog": 12},
				"rapid":     map[string]any{"games": 4, "rating": 2650, "rd": 150, "prog": 0, "prov": true},
				"classical": map[string]any{"games": 0, "rating": 1500, "rd": 500, "prog": 0, "prov": true},
				"puzzle":    map[string]any{"games": 50, "rating": 2900},
				"chess960":  map[string]any{"games": 10, "rating": 2500},
			}})
		case "/api/user/drnyk/rating-history":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				{"name": "Bullet", "points": [][]int{{2025, 11, 31, 3150}, {2026, 0, 2, 3230}, {2026, 1, 9, 3201}}},
				{"name": "Rapid", "points": [][]int{{2026, 10, 3, 2650}}},
				{"name": "puzzle", "points": [][]int{{2026, 0, 1, 2900}}},
				{"name": "Classical", "points": [][]int{}},
				{"name": "Chess960", "points": [][]int{{2026, 4, 1, 2480}, {2026, 5, 1, 2500}}},
			})
		case "/pub/player/hikaru/stats":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"chess_blitz": map[string]any{"last": map[string]any{"rating": 3301, "rd": 40},
					"best": map[string]any{"rating": 3400, "date": 1700000000}, "record": map[string]any{"win": 70, "loss": 20, "draw": 10}},
				"chess_daily": map[string]any{"last": map[string]any{"rating": 2200, "rd": 200},
					"record": map[string]any{"win": 1, "loss": 0, "draw": 0}},
				"chess960_daily": map[string]any{"last": map[string]any{"rating": 2000},
					"record": map[string]any{"win": 2, "loss": 1, "draw": 0}},
				"tactics": map[string]any{"highest": map[string]any{"rating": 3000}},
				"fide":    0,
			})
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

func TestAccountsOnBothSitesExactFirstThenTitled(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	found, err := d.Accounts(context.Background(), "Hikaru")
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, a := range found {
		got = append(got, a.Site+":"+a.Username)
	}
	want := "[chesscom:hikaru lichess:Hikaru lichess:HikaruB lichess:hikaru5]"
	if fmt.Sprint(got) != want {
		t.Fatalf("got %v, want %s (bots and bad names left out)", got, want)
	}
	if found[0].Name == nil || *found[0].Name != "Hikaru Nakamura" || found[0].Title == nil || *found[0].Title != "GM" {
		t.Errorf("chess.com account %+v", found[0])
	}
	if found[2].Title == nil || *found[2].Title != "IM" || found[2].Name != nil {
		t.Errorf("lichess account %+v", found[2])
	}
	before := calls
	if _, err := d.Accounts(context.Background(), "hikaru"); err != nil || calls != before {
		t.Errorf("asked again: %d calls, %v", calls-before, err)
	}
}

func TestAccountsLeaveOutASiteThatHasNone(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	found, err := d.Accounts(context.Background(), "nobody")
	if err != nil || len(found) != 0 {
		t.Fatalf("%v %+v", err, found)
	}
	if _, err := d.Accounts(context.Background(), "a/b"); !errors.Is(err, players.ErrNotFound) {
		t.Errorf("bad name: %v", err)
	}
}

func TestAccountsUnavailableWhenNeitherSiteAnswers(t *testing.T) {
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer down.Close()
	d := &players.Directory{Lichess: down.URL, ChessCom: down.URL, UserAgent: "test"}
	if _, err := d.Accounts(context.Background(), "hikaru"); !errors.Is(err, players.ErrUnavailable) {
		t.Fatalf("want ErrUnavailable, got %v", err)
	}
}

func TestLichessRatingsWithTheirHistory(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	r, err := d.Ratings(context.Background(), "lichess", "DrNyk")
	if err != nil {
		t.Fatal(err)
	}
	// Unplayed speeds and the other perfs (other variants) are left out; Chess960 and puzzles are
	// pools of their own; best comes from the history.
	want := []players.Rating{
		{Speed: "bullet", Rating: 3201, Games: 900, Best: ptr(3230)},
		{Speed: "rapid", Rating: 2650, Games: 4, Best: ptr(2650), Provisional: true},
		{Speed: "chess960", Rating: 2500, Games: 10, Best: ptr(2500)},
		{Speed: "puzzle", Rating: 2900, Games: 50, Best: ptr(2900)},
	}
	if r.Username != "DrNyk" || !reflect.DeepEqual(r.Ratings, want) {
		t.Fatalf("got %+v", r)
	}
	if len(r.History) != 4 || r.History[0].Speed != "bullet" || r.History[2].Speed != "chess960" ||
		r.History[3].Speed != "puzzle" ||
		!reflect.DeepEqual(r.History[0].Points[0], players.RatingPoint{Date: "2025-12-31", Rating: 3150}) {
		t.Fatalf("history %+v", r.History)
	}
	before := calls
	if _, err := d.Ratings(context.Background(), "lichess", "drnyk"); err != nil || calls != before {
		t.Fatalf("cached: %v, %d calls", err, calls-before)
	}
}

func TestChessComRatingsHaveNoHistory(t *testing.T) {
	calls := 0
	srv, d := sites(t, &calls)
	defer srv.Close()
	r, err := d.Ratings(context.Background(), "chesscom", "Hikaru")
	if err != nil {
		t.Fatal(err)
	}
	want := []players.Rating{
		{Speed: "blitz", Rating: 3301, Games: 100, Best: ptr(3400)},
		{Speed: "correspondence", Rating: 2200, Games: 1},
		{Speed: "chess960", Rating: 2000, Games: 3},
	}
	if r.Username != "Hikaru" || !reflect.DeepEqual(r.Ratings, want) || r.History == nil || len(r.History) != 0 {
		t.Fatalf("got %+v", r)
	}
	if _, err := d.Ratings(context.Background(), "chesscom", "nobody"); !errors.Is(err, players.ErrNotFound) {
		t.Fatalf("unknown account: %v", err)
	}
	if _, err := d.Ratings(context.Background(), "fics", "hikaru"); !errors.Is(err, players.ErrNotFound) {
		t.Fatalf("unknown site: %v", err)
	}
}

func ptr(n int) *int { return &n }

func TestFederationTellsNoneFromAFailure(t *testing.T) {
	calls := 0
	_, d := sites(t, &calls)
	ctx := context.Background()
	if fed, err := d.Federation(ctx, "1"); err != nil || fed != "NOR" {
		t.Fatalf("known: %q %v", fed, err)
	}
	if fed, err := d.Federation(ctx, "7"); err != nil || fed != "" {
		t.Fatalf("no federation given: %q %v", fed, err)
	}
	if fed, err := d.Federation(ctx, "404404"); err != nil || fed != "" {
		t.Fatalf("unknown to FIDE: %q %v", fed, err)
	}
	if _, err := d.Federation(ctx, "503"); err == nil {
		t.Fatal("a failure was taken for no federation")
	}
}
