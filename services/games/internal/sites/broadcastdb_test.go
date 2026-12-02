package sites_test

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/klauspost/compress/zstd"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
)

const dbMonth = `[Event "Somewhere"]
[Date "2026.10.05"]
[White "Carlsen, Magnus"]
[Black "Caruana, Fabiano"]
[Result "1-0"]
[WhiteFideId "1503014"]
[BlackFideId "0"]
[Variant "Standard"]
[GameURL "https://lichess.org/broadcast/some-event/round-1/AbCdEfGh/game0001"]

1. e4 { [%eval 0.3] [%clk 1:30:00] } 1... e5 (1... c5 2. Nf3) 2. Nf3 1-0

[Event "Somewhere"]
[Date "2026.10.05"]
[White "A"]
[Black "B"]
[Result "*"]
[GameURL "https://lichess.org/broadcast/some-event/round-1/AbCdEfGh/game0002"]

1. d4 *

[Event "Somewhere"]
[White "A"]
[Black "B"]
[Result "1-0"]
[Termination "Unplayed"]
[GameURL "https://lichess.org/broadcast/some-event/round-1/AbCdEfGh/game0003"]

1-0

[Event "Freestyle"]
[UTCDate "2026.10.07"]
[White "Carlsen, Magnus"]
[Black "Nakamura, Hikaru"]
[Result "1/2-1/2"]
[FEN "nrbkqbrn/pppppppp/8/8/8/8/PPPPPPPP/NRBKQBRN w GBgb - 0 1"]
[GameURL "https://lichess.org/broadcast/freestyle/round-1/AbCdEfGh/game0004"]

1. e4 e5 1/2-1/2
`

func broadcastDB(t *testing.T) *httptest.Server {
	t.Helper()
	var packed bytes.Buffer
	enc, _ := zstd.NewWriter(&packed)
	_, _ = enc.Write([]byte(strings.ReplaceAll(dbMonth, "\n", "\r\n")))
	_ = enc.Close()
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/broadcast/list.txt":
			_, _ = w.Write([]byte(srv.URL + "/broadcast/lichess_db_broadcast_2026-10.pgn.zst\n" +
				"https://evil.example/broadcast/lichess_db_broadcast_2026-11.pgn.zst\n" +
				srv.URL + "/broadcast/lichess_db_broadcast_2020-01.pgn.zst\n"))
		case "/broadcast/lichess_db_broadcast_2026-10.pgn.zst":
			_, _ = w.Write(packed.Bytes())
		default:
			http.NotFound(w, r)
		}
	}))
	return srv
}

func TestBroadcastDBMonthsOldestFirstAndOnlyItsOwn(t *testing.T) {
	srv := broadcastDB(t)
	defer srv.Close()
	months, err := (&sites.BroadcastDB{Base: srv.URL, UserAgent: ua}).Months(context.Background())
	if err != nil || strings.Join(months, " ") != "2020-01 2026-10" {
		t.Fatalf("%v %v", months, err)
	}
}

func TestBroadcastDBKeepsFinishedPlayedGamesMovesOnly(t *testing.T) {
	srv := broadcastDB(t)
	defer srv.Close()
	var got []sites.OTBGame
	err := (&sites.BroadcastDB{Base: srv.URL, UserAgent: ua}).Read(context.Background(), "2026-10", func(g sites.OTBGame) error {
		got = append(got, g)
		return nil
	})
	if err != nil || len(got) != 2 {
		t.Fatalf("%v: %d games %+v", err, len(got), got)
	}
	g := got[0]
	if g.ID != "game0001" || g.WhiteFide != "1503014" || g.BlackFide != "" || g.Variant != "standard" ||
		!g.Played.Equal(time.Date(2026, 10, 5, 0, 0, 0, 0, time.UTC)) || g.Month != "2026-10" {
		t.Errorf("first %+v", g)
	}
	if strings.Contains(g.PGN, "%eval") || strings.Contains(g.PGN, "c5") || !strings.Contains(g.PGN, "2. Nf3 1-0") {
		t.Errorf("comments or side lines kept: %q", g.PGN)
	}
	// A Freestyle game without a Variant tag, from its shuffled start, dated by UTCDate.
	if f := got[1]; f.ID != "game0004" || f.Variant != "chess960" || f.Played.Day() != 7 {
		t.Errorf("freestyle %+v", f)
	}
	if err := (&sites.BroadcastDB{Base: srv.URL, UserAgent: ua}).Read(context.Background(), "../x", nil); err == nil {
		t.Error("a month that is not YYYY-MM was read")
	}
}

// index stands in for the store's broadcast index.
type index struct {
	until time.Time
	games [][2]string // id, pgn, newest first
	asked string
}

func (x *index) OTBUntil(context.Context) (time.Time, error) { return x.until, nil }

func (x *index) OTBGames(_ context.Context, fideID, nameKey string, from, to int, emit func(id, pgn string) error) error {
	x.asked = fideID + "|" + nameKey
	for _, g := range x.games {
		if err := emit(g[0], g[1]); err != nil {
			return err
		}
	}
	return nil
}

func TestBroadcastsReadTheIndexFirstThenOnlyNewerTournaments(t *testing.T) {
	srv := broadcasts(t, map[string]string{
		"newerTou": otb("Carlsen, Magnus", "1503014", "A", "1", "1-0", "1. e4") + otb("B", "2", "Carlsen, Magnus", "1503014", "0-1", "1. d4"),
		"olderTou": otb("Carlsen, Magnus", "1503014", "C", "3", "1-0", "1. c4"),
	})
	defer srv.Close()
	// The index ends in 2023: olderTou (2021) is in it, newerTou (2025) is not, but for its first
	// game, which the index already gave.
	idx := &index{until: time.Date(2023, 1, 1, 0, 0, 0, 0, time.UTC), games: [][2]string{
		{"g0000000", "indexed e4"}, {"known123", "known"}, {"idx00002", "indexed old"},
	}}
	ctx := sites.WithKnown(context.Background(), func(h string) bool { return h == "broadcast:known123" })
	var got []string
	err := (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait, Index: idx}).Fetch(ctx, "1503014", 10, func(p string) error {
		got = append(got, p)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if idx.asked != "1503014|carlsen magnus" {
		t.Errorf("asked the index for %q", idx.asked)
	}
	if len(got) != 3 || got[0] != "indexed e4" || got[1] != "indexed old" || !strings.Contains(got[2], "1. d4") {
		t.Fatalf("got %q", got)
	}

	// The cap counts the index's games too.
	got = nil
	err = (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait, Index: idx}).Fetch(ctx, "1503014", 1, func(p string) error {
		got = append(got, p)
		return nil
	})
	if err != nil || len(got) != 1 {
		t.Fatalf("cap: %v %q", err, got)
	}
}

func TestBroadcastsIndexErrorStopsTheImport(t *testing.T) {
	srv := broadcasts(t, nil)
	defer srv.Close()
	stop := errors.New("database down")
	err := (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait, Index: failing{stop}}).Fetch(context.Background(), "1503014", 10,
		func(string) error { return nil })
	if !errors.Is(err, stop) {
		t.Fatalf("want the index's error, got %v", err)
	}
}

type failing struct{ err error }

func (f failing) OTBUntil(context.Context) (time.Time, error) { return time.Time{}, f.err }
func (f failing) OTBGames(context.Context, string, string, int, int, func(string, string) error) error {
	return f.err
}

func TestBroadcastsLimitedAfterTheIndexEndWithItsGames(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/fide/player/1503014" {
			_, _ = w.Write([]byte(`{"id": 1503014, "name": "Carlsen, Magnus"}`))
			return
		}
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()
	var waited []time.Duration
	wait := func(_ context.Context, d time.Duration) error { waited = append(waited, d); return nil }
	idx := &index{until: time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC), games: [][2]string{{"g0000001", "indexed"}}}
	var got []string
	err := (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: wait, Index: idx}).Fetch(context.Background(), "1503014", 10,
		func(p string) error { got = append(got, p); return nil })
	if err != nil || len(got) != 1 {
		t.Fatalf("%v %q", err, got)
	}
	for _, d := range waited {
		if d > 5*time.Second {
			t.Errorf("waited %v for a crawl the index made a bonus", d)
		}
	}
	// Without the index, the limit is still an error.
	err = (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: wait}).Fetch(context.Background(), "1503014", 10,
		func(string) error { return nil })
	if !errors.Is(err, sites.ErrRateLimited) {
		t.Fatalf("without an index: %v", err)
	}
}

// Games indexed before Freestyle games were tagged leave the index tagged.
func TestIndexedFreestyleWithoutATagIsTagged(t *testing.T) {
	srv := broadcasts(t, nil)
	defer srv.Close()
	old := "[White \"Carlsen, Magnus\"]\n[FEN \"bnrqkrnb/pppppppp/8/8/8/8/PPPPPPPP/BNRQKRNB w KQkq - 0 1\"]\n\n1. e4 1-0\n"
	idx := &index{until: time.Date(2030, 1, 1, 0, 0, 0, 0, time.UTC), games: [][2]string{{"free0001", old}}}
	var got []string
	err := (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait, Index: idx}).Fetch(context.Background(), "1503014", 1,
		func(p string) error { got = append(got, p); return nil })
	if err != nil || len(got) != 1 || !strings.HasPrefix(got[0], "[Variant \"Chess960\"]\n") {
		t.Fatalf("%v %q", err, got)
	}
}
