package sites_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/pgn"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
)

const ua = "RoyaleGambitUltimate/test (+https://github.com/aminammar1/royale-gambit-ultimate)"

func game(n int) string {
	return fmt.Sprintf("[White \"w%d\"]\n[Black \"b%d\"]\n\n1. e4 e5 1-0\n", n, n)
}

func collect(t *testing.T, f sites.Fetcher, user string, max int) ([]string, error) {
	t.Helper()
	var got []string
	err := f.Fetch(context.Background(), user, max, func(pgn string) error {
		got = append(got, pgn)
		return nil
	})
	return got, err
}

func noWait(context.Context, time.Duration) error { return nil }

func TestLichessStreamsStandardAndChess960Games(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Standard speeds and Chess960 only, so max counts those (other variants are their own perfs).
		if r.URL.Query().Get("perfType") != "ultraBullet,bullet,blitz,rapid,classical,correspondence,chess960" {
			t.Errorf("perfType %q", r.URL.Query().Get("perfType"))
		}
		if r.URL.Path != "/api/games/user/alice" || r.URL.Query().Get("max") != "3" || r.URL.Query().Get("pgnInJson") != "true" {
			t.Errorf("unexpected request %s", r.URL)
		}
		if r.Header.Get("User-Agent") != ua || r.Header.Get("Accept") != "application/x-ndjson" {
			t.Errorf("headers %v", r.Header)
		}
		for i, v := range []string{"standard", "chess960", "crazyhouse", "standard", "fromPosition"} {
			_ = json.NewEncoder(w).Encode(map[string]any{"id": fmt.Sprint(i), "variant": v, "pgn": game(i)})
		}
	}))
	defer srv.Close()
	got, err := collect(t, &sites.Lichess{Base: srv.URL, UserAgent: ua, Wait: noWait}, "alice", 3)
	if err != nil {
		t.Fatal(err)
	}
	// Chess960 is kept; another variant is not.
	if len(got) != 3 || !strings.Contains(got[0], "w0") || !strings.Contains(got[1], "w1") || !strings.Contains(got[2], "w3") {
		t.Fatalf("got %q", got)
	}
}

func TestLichessBetweenYears(t *testing.T) {
	var q url.Values
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q = r.URL.Query()
	}))
	defer srv.Close()
	ctx := sites.WithYears(context.Background(), 2022, 2023)
	if err := (&sites.Lichess{Base: srv.URL, UserAgent: ua, Wait: noWait}).Fetch(ctx, "alice", 5, func(string) error { return nil }); err != nil {
		t.Fatal(err)
	}
	since := time.Date(2022, 1, 1, 0, 0, 0, 0, time.UTC).UnixMilli()
	until := time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC).UnixMilli()
	if q.Get("since") != fmt.Sprint(since) || q.Get("until") != fmt.Sprint(until) {
		t.Fatalf("since %q until %q", q.Get("since"), q.Get("until"))
	}
	ctx = sites.WithYears(context.Background(), 2022, 0)
	_ = (&sites.Lichess{Base: srv.URL, UserAgent: ua, Wait: noWait}).Fetch(ctx, "alice", 5, func(string) error { return nil })
	if q.Get("since") != fmt.Sprint(since) || q.Has("until") {
		t.Fatalf("open end: since %q until %q", q.Get("since"), q.Get("until"))
	}
}

func TestLichessUnknownPlayer(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	defer srv.Close()
	_, err := collect(t, &sites.Lichess{Base: srv.URL, UserAgent: ua, Wait: noWait}, "nobody", 10)
	if !errors.Is(err, sites.ErrNoSuchPlayer) {
		t.Fatalf("want ErrNoSuchPlayer, got %v", err)
	}
}

func TestLichessWaitsOnRateLimit(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"id": "x", "variant": "standard", "pgn": game(1)})
	}))
	defer srv.Close()
	var waited time.Duration
	l := &sites.Lichess{Base: srv.URL, UserAgent: ua, Wait: func(_ context.Context, d time.Duration) error { waited += d; return nil }}
	got, err := collect(t, l, "alice", 10)
	if err != nil || len(got) != 1 {
		t.Fatalf("got %d games, err %v", len(got), err)
	}
	// Lichess asks for a full minute after a 429.
	if waited != time.Minute {
		t.Fatalf("waited %v", waited)
	}
}

func TestLichessGivesUpAfterRepeatedRateLimits(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()
	_, err := collect(t, &sites.Lichess{Base: srv.URL, UserAgent: ua, Wait: noWait}, "alice", 10)
	if !errors.Is(err, sites.ErrRateLimited) {
		t.Fatalf("want ErrRateLimited, got %v", err)
	}
}

func chessCom(t *testing.T) *httptest.Server {
	t.Helper()
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("User-Agent") != ua {
			t.Errorf("user agent %q", r.Header.Get("User-Agent"))
		}
		switch r.URL.Path {
		case "/pub/player/carol/games/archives":
			_ = json.NewEncoder(w).Encode(map[string]any{"archives": []string{
				srv.URL + "/pub/player/carol/games/2024/12",
				srv.URL + "/pub/player/carol/games/2025/01",
				"https://evil.example/pub/player/carol/games/2025/02", // never followed
			}})
		case "/pub/player/carol/games/2025/01":
			_ = json.NewEncoder(w).Encode(map[string]any{"games": []map[string]any{
				{"rules": "chess", "pgn": game(1)},
				{"rules": "chess960", "pgn": game(2)},
				{"rules": "chess", "pgn": game(3)},
			}})
		case "/pub/player/carol/games/2024/12":
			_ = json.NewEncoder(w).Encode(map[string]any{"games": []map[string]any{
				{"rules": "chess", "pgn": game(4)},
				{"rules": "chess", "pgn": game(5)},
			}})
		default:
			http.NotFound(w, r)
		}
	}))
	return srv
}

func TestChessComNewestMonthFirstNewestGameFirst(t *testing.T) {
	srv := chessCom(t)
	defer srv.Close()
	got, err := collect(t, &sites.ChessCom{Base: srv.URL, UserAgent: ua, Wait: noWait}, "Carol", 3)
	if err != nil {
		t.Fatal(err)
	}
	// January, newest first (2 is Chess960, kept); the cap stops there.
	want := []string{"w3", "w2", "w1"}
	if len(got) != len(want) {
		t.Fatalf("got %q", got)
	}
	for i := range want {
		if !strings.Contains(got[i], want[i]) {
			t.Fatalf("game %d is %q, want %s", i, got[i], want[i])
		}
	}
}

func TestChessComBetweenYears(t *testing.T) {
	srv := chessCom(t)
	defer srv.Close()
	got, err := collect(t, &sites.ChessCom{Base: srv.URL, UserAgent: ua, Wait: noWait}, "carol", 10)
	if err != nil || len(got) != 5 {
		t.Fatalf("all years: %v %q", err, got)
	}
	ctx := sites.WithYears(context.Background(), 0, 2024)
	got = nil
	err = (&sites.ChessCom{Base: srv.URL, UserAgent: ua, Wait: noWait}).Fetch(ctx, "carol", 10, func(p string) error {
		got = append(got, p)
		return nil
	})
	// Only December 2024 (5, then 4).
	if err != nil || len(got) != 2 || !strings.Contains(got[0], "w5") || !strings.Contains(got[1], "w4") {
		t.Fatalf("to 2024: %v %q", err, got)
	}
}

func TestChessComUnknownPlayer(t *testing.T) {
	srv := chessCom(t)
	defer srv.Close()
	_, err := collect(t, &sites.ChessCom{Base: srv.URL, UserAgent: ua, Wait: noWait}, "nobody", 10)
	if !errors.Is(err, sites.ErrNoSuchPlayer) {
		t.Fatalf("want ErrNoSuchPlayer, got %v", err)
	}
}

func TestStopsWhenTheCallerSaysSo(t *testing.T) {
	srv := chessCom(t)
	defer srv.Close()
	stop := errors.New("stop")
	n := 0
	err := (&sites.ChessCom{Base: srv.URL, UserAgent: ua, Wait: noWait}).Fetch(context.Background(), "carol", 10,
		func(string) error { n++; return stop })
	if !errors.Is(err, stop) || n != 1 {
		t.Fatalf("n %d err %v", n, err)
	}
}

// A Chess.com account whose archive list answers 404 is still read, month by month, newest
// first, back to the month it was opened.
func TestChessComWithoutAnArchiveList(t *testing.T) {
	var asked []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.URL.Path)
		switch r.URL.Path {
		case "/pub/player/magnus":
			// Opened 15 November 2024.
			_ = json.NewEncoder(w).Encode(map[string]any{"joined": time.Date(2024, 11, 15, 0, 0, 0, 0, time.UTC).Unix()})
		case "/pub/player/magnus/games/2025/02":
			_ = json.NewEncoder(w).Encode(map[string]any{"games": []map[string]any{{"rules": "chess", "pgn": game(7)}}})
		case "/pub/player/magnus/games/2024/11":
			_ = json.NewEncoder(w).Encode(map[string]any{"games": []map[string]any{{"rules": "chess", "pgn": game(8)}}})
		default:
			http.NotFound(w, r) // the archive list, and the months without games
		}
	}))
	defer srv.Close()
	now := func() time.Time { return time.Date(2025, 2, 20, 12, 0, 0, 0, time.UTC) }
	got, err := collect(t, &sites.ChessCom{Base: srv.URL, UserAgent: ua, Wait: noWait, Now: now}, "Magnus", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || !strings.Contains(got[0], "w7") || !strings.Contains(got[1], "w8") {
		t.Fatalf("got %q", got)
	}
	want := []string{"/pub/player/magnus/games/archives", "/pub/player/magnus", "/pub/player/magnus/games/2025/02",
		"/pub/player/magnus/games/2025/01", "/pub/player/magnus/games/2024/12", "/pub/player/magnus/games/2024/11"}
	if strings.Join(asked, " ") != strings.Join(want, " ") {
		t.Fatalf("asked %v", asked)
	}
}

// gamesOf splits a tournament's PGN at its [Event tags.
func gamesOf(text string) []string {
	var out []string
	for _, g := range strings.Split(text, "[Event ") {
		if strings.TrimSpace(g) != "" {
			out = append(out, "[Event "+g)
		}
	}
	return out
}

// broadcasts stands in for Lichess: FIDE's list, the broadcast search (olderTou ended in 2021,
// newerTou in 2025), each tournament's player page (the games naming the FIDE id, by round) and
// each game's own PGN (/api/study/<tournament>/g<index>.pgn here).
func broadcasts(t *testing.T, pgnOf map[string]string) *httptest.Server {
	t.Helper()
	y2021 := time.Date(2021, 6, 1, 0, 0, 0, 0, time.UTC).UnixMilli()
	y2025 := time.Date(2025, 6, 1, 0, 0, 0, 0, time.UTC).UnixMilli()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
		switch {
		case r.URL.Path == "/api/fide/player/1503014":
			_ = json.NewEncoder(w).Encode(map[string]any{"id": 1503014, "name": "Carlsen, Magnus"})
		case r.URL.Path == "/api/broadcast/search":
			if r.URL.Query().Get("q") != "Carlsen" {
				t.Errorf("searched %q", r.URL.Query().Get("q"))
			}
			if r.URL.Query().Get("page") != "1" {
				_ = json.NewEncoder(w).Encode(map[string]any{"currentPageResults": []any{}})
				return
			}
			tour := func(id string, last int64) map[string]any {
				return map[string]any{"tour": map[string]any{"id": id, "dates": []int64{last - 1000, last}}}
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"nextPage": 2, "currentPageResults": []any{
				tour("olderTou", y2021), tour("newerTou", y2025), tour("../../x", y2025), tour("newerTou", y2025),
			}})
		case len(parts) == 4 && parts[0] == "broadcast" && parts[2] == "players":
			text, ok := pgnOf[parts[1]]
			if !ok || parts[3] != "1503014" {
				http.NotFound(w, r)
				return
			}
			var list []map[string]string
			for k, g := range gamesOf(text) {
				if strings.Contains(g, `FideId "1503014"`) {
					list = append(list, map[string]string{"round": parts[1], "id": fmt.Sprintf("g%07d", k)})
				}
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"games": list})
		case len(parts) == 4 && parts[0] == "api" && parts[1] == "study":
			var k int
			if _, err := fmt.Sscanf(parts[3], "g%07d.pgn", &k); err == nil {
				if g := gamesOf(pgnOf[parts[2]]); k < len(g) {
					_, _ = io.WriteString(w, g[k])
					return
				}
			}
			http.NotFound(w, r)
		case strings.HasPrefix(r.URL.Path, "/api/fide/player/"):
			http.NotFound(w, r) // no such FIDE id
		default:
			t.Errorf("asked %s", r.URL.Path) // never a whole tournament's PGN
			http.NotFound(w, r)
		}
	}))
}

func otb(white, wid, black, bid, result, moves string) string {
	return `[Event "Somewhere"]
[White "` + white + `"]
[Black "` + black + `"]
[Result "` + result + `"]
[WhiteFideId "` + wid + `"]
[BlackFideId "` + bid + `"]

` + moves + ` ` + result + "\n\n"
}

func TestBroadcastsKeepTheirFinishedGamesWithoutComments(t *testing.T) {
	srv := broadcasts(t, map[string]string{
		"newerTou": otb("Carlsen, Magnus", "1503014", "Caruana, Fabiano", "2020009", "1-0", "1. e4 { [%eval 0.3] [%clk 1:59:00] } (1. d4 d5 (1... Nf6)) 1... e5 2. Nf3") +
			otb("So, Wesley", "5202213", "Caruana, Fabiano", "2020009", "0-1", "1. d4 d5") + // not his
			otb("Gukesh D", "46616543", "Carlsen, Magnus", "1503014", "*", "1. c4") + // unfinished
			strings.Replace(otb("Carlsen, Magnus", "1503014", "Nakamura, Hikaru", "2016192", "1-0", "1. e4"),
				"[Result", "[Variant \"Chess960\"]\n[Result", 1) + // Freestyle: kept
			strings.Replace(otb("Carlsen, Magnus", "1503014", "Caruana, Fabiano", "2020009", "1-0", "1. e4"),
				"[Result", "[FEN \"bnrqkrnb/pppppppp/8/8/8/8/PPPPPPPP/BNRQKRNB w KQkq - 0 1\"]\n[Result", 1), // Freestyle, no Variant tag: given one
		"olderTou": otb("Carlsen, Magnus", "1503014", "Anand, Viswanathan", "5000017", "1/2-1/2", "1. Nf3 Nf6"),
	})
	defer srv.Close()
	var steps []string
	ctx := sites.WithSteps(context.Background(), func(done, total int) { steps = append(steps, fmt.Sprintf("%d/%d", done, total)) })
	var got []string
	err := (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}).Fetch(ctx, "1503014", 10, func(p string) error {
		got = append(got, p)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 4 {
		t.Fatalf("got %d games: %q", len(got), got)
	}
	// The newest round first: the Freestyle games, the one without a Variant tag given one.
	if !strings.Contains(got[0], "[Variant \"Chess960\"]") || !strings.Contains(got[0], "BNRQKRNB") {
		t.Errorf("Freestyle without a Variant tag: %q", got[0])
	}
	if !strings.Contains(got[1], "Nakamura") || strings.Count(got[1], "[Variant") != 1 {
		t.Errorf("Freestyle: %q", got[1])
	}
	got = got[2:]
	// Two tournaments found on the first page (the bad id and the repeat left out), read one by one;
	// the second page finds none.
	if strings.Join(steps, " ") != "0/2 1/2 2/2 2/2" {
		t.Errorf("steps %v", steps)
	}
	if !strings.Contains(got[0], "Caruana") || !strings.HasSuffix(got[0], "\n\n1. e4 1... e5 2. Nf3 1-0\n") {
		t.Errorf("first (newest tournament), comments and side lines gone: %q", got[0])
	}
	if !strings.Contains(got[1], "Anand") {
		t.Errorf("second %q", got[1])
	}
}

func TestBroadcastsBetweenYears(t *testing.T) {
	srv := broadcasts(t, map[string]string{
		"newerTou": otb("Carlsen, Magnus", "1503014", "A", "1", "1-0", "1. e4"),
		"olderTou": otb("Carlsen, Magnus", "1503014", "B", "2", "1-0", "1. d4"),
	})
	defer srv.Close()
	for _, c := range []struct {
		from, to int
		want     string
	}{{2024, 2026, `"A"`}, {2020, 2022, `"B"`}} {
		ctx := sites.WithYears(context.Background(), c.from, c.to)
		var got []string
		err := (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}).Fetch(ctx, "1503014", 10, func(p string) error {
			got = append(got, p)
			return nil
		})
		if err != nil || len(got) != 1 || !strings.Contains(got[0], c.want) {
			t.Errorf("%d-%d: %v %q", c.from, c.to, err, got)
		}
	}
}

func TestBroadcastsStopAtTheCap(t *testing.T) {
	srv := broadcasts(t, map[string]string{
		"newerTou": otb("Carlsen, Magnus", "1503014", "A", "1", "1-0", "1. e4") + otb("B", "2", "Carlsen, Magnus", "1503014", "0-1", "1. d4"),
		"olderTou": otb("Carlsen, Magnus", "1503014", "C", "3", "1-0", "1. c4"),
	})
	defer srv.Close()
	got, err := collect(t, &sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}, "1503014", 1)
	if err != nil || len(got) != 1 {
		t.Fatalf("got %d, %v", len(got), err)
	}
}

func TestBroadcastsUnknownFideID(t *testing.T) {
	srv := broadcasts(t, nil)
	defer srv.Close()
	for _, id := range []string{"999", "abc"} {
		_, err := collect(t, &sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}, id, 10)
		if !errors.Is(err, sites.ErrNoSuchPlayer) {
			t.Errorf("%s: want ErrNoSuchPlayer, got %v", id, err)
		}
	}
}

// Found by the chess review: a ";" comment ends at its line, and a comment that wraps onto a line
// starting with "[" is no new game.
func TestBroadcastCommentsNeverCutOrSwallowMoves(t *testing.T) {
	text := "[Event \"x\"]\n[White \"Carlsen, Magnus\"]\n[Black \"B\"]\n[Result \"1-0\"]\n[WhiteFideId \"1503014\"]\n\n" +
		"1. e4 ; good move {not a comment start\ne5 {\n[%clk 1:00:00] } 2. Nf3 Nc6 1-0\n\n" +
		"[Event \"y\"]\n[White \"Carlsen, Magnus\"]\n[Black \"C\"]\n[Result \"0-1\"]\n[WhiteFideId \"1503014\"]\n\n1. d4 0-1\n"
	srv := broadcasts(t, map[string]string{"newerTou": text})
	defer srv.Close()
	got, err := collect(t, &sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}, "1503014", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 {
		t.Fatalf("got %d games: %q", len(got), got)
	}
	// Newest round first: the second game comes first.
	got[0], got[1] = got[1], got[0]
	if !strings.HasSuffix(got[0], "\n\n1. e4\ne5 2. Nf3 Nc6 1-0\n") {
		t.Errorf("first game's moves: %q", got[0])
	}
	// And the chess library reads every move of it.
	if g, err := pgn.One(got[0]); err != nil || g.PlyCount != 4 || g.Result != "1-0" {
		t.Errorf("read back: %v %+v", err, g)
	}
	if !strings.HasPrefix(got[1], "[Event \"y\"]") || !strings.Contains(got[1], "1. d4 0-1") {
		t.Errorf("second game: %q", got[1])
	}
}

// Knockout games never played (the match was decided) are broadcast as "1. d4 1-0" with
// Termination "Unplayed", and some forfeits with no move at all: neither is a game.
func TestBroadcastsLeaveOutUnplayedGames(t *testing.T) {
	unplayed := strings.Replace(otb("Artemiev, Vladislav", "24101605", "Carlsen, Magnus", "1503014", "1-0", "1. d4"),
		"[Result", "[Termination \"Unplayed\"]\n[Result", 1)
	srv := broadcasts(t, map[string]string{
		"newerTou": unplayed +
			otb("Carlsen, Magnus", "1503014", "Nepomniachtchi, Ian", "4168119", "1/2-1/2", "") + // no move
			otb("Carlsen, Magnus", "1503014", "Caruana, Fabiano", "2020009", "1-0", "1. e4 e5"),
	})
	defer srv.Close()
	got, err := collect(t, &sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}, "1503014", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || !strings.Contains(got[0], "Caruana") {
		t.Fatalf("got %d games: %q", len(got), got)
	}
}

// Brace comments do not nest: a "{" inside one is plain text, and the comment ends at the first "}".
func TestBroadcastBraceInsideACommentIsText(t *testing.T) {
	srv := broadcasts(t, map[string]string{
		"newerTou": otb("Carlsen, Magnus", "1503014", "B", "2", "1-0", "1. e4 { see {here } e5 2. Nf3"),
	})
	defer srv.Close()
	got, err := collect(t, &sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}, "1503014", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || !strings.HasSuffix(got[0], "\n\n1. e4 e5 2. Nf3 1-0\n") {
		t.Fatalf("got %q", got)
	}
}

// A game written with Windows line ends is read as any other.
func TestBroadcastsReadCRLFGames(t *testing.T) {
	srv := broadcasts(t, map[string]string{
		"newerTou": strings.ReplaceAll(otb("Carlsen, Magnus", "1503014", "B", "2", "1-0", "1. e4 { x } e5"), "\n", "\r\n"),
	})
	defer srv.Close()
	got, err := collect(t, &sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}, "1503014", 10)
	if err != nil || len(got) != 1 || !strings.HasSuffix(got[0], "\n\n1. e4 e5 1-0\n") {
		t.Fatalf("%v %q", err, got)
	}
}

// A game the archive already has is passed over before it is read: Lichess is asked less.
func TestBroadcastsPassOverKnownGames(t *testing.T) {
	var asked []string
	srv := broadcasts(t, map[string]string{
		"newerTou": otb("Carlsen, Magnus", "1503014", "A", "1", "1-0", "1. e4") + otb("B", "2", "Carlsen, Magnus", "1503014", "0-1", "1. d4"),
	})
	defer srv.Close()
	ctx := sites.WithKnown(context.Background(), func(hash string) bool {
		asked = append(asked, hash)
		return hash == "broadcast:g0000000"
	})
	var got []string
	err := (&sites.Broadcasts{Base: srv.URL, UserAgent: ua, Wait: noWait}).Fetch(ctx, "1503014", 10, func(p string) error {
		got = append(got, p)
		return nil
	})
	if err != nil || len(got) != 1 || !strings.Contains(got[0], `"B"`) {
		t.Fatalf("%v %q", err, got)
	}
	if strings.Join(asked, " ") != "broadcast:g0000001 broadcast:g0000000" {
		t.Errorf("asked about %v", asked)
	}
}
