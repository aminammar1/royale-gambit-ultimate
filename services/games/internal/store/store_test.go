package store_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/testcontainers/testcontainers-go"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/pgn"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

var db *store.Store

// pool reads the tables directly, for what the store does not answer.
var pool *pgxpool.Pool

func TestMain(m *testing.M) {
	ctx := context.Background()
	pg, err := tcpostgres.Run(ctx, "postgres:19.0-trixie",
		tcpostgres.WithDatabase("games"), tcpostgres.WithUsername("games"), tcpostgres.WithPassword("games"),
		tcpostgres.BasicWaitStrategies())
	if err != nil {
		fmt.Println("postgres:", err)
		os.Exit(1)
	}
	url, _ := pg.ConnectionString(ctx, "sslmode=disable")
	if err := store.Migrate(url); err != nil {
		fmt.Println("migrate:", err)
		os.Exit(1)
	}
	if pool, err = pgxpool.New(ctx, url); err != nil {
		fmt.Println("pool:", err)
		os.Exit(1)
	}
	if db, err = store.Open(ctx, url); err != nil {
		fmt.Println("open:", err)
		os.Exit(1)
	}
	code := m.Run()
	db.Close()
	_ = testcontainers.TerminateContainer(pg)
	os.Exit(code)
}

func games(t *testing.T, texts ...string) []*pgn.Game {
	t.Helper()
	var out []*pgn.Game
	for _, text := range texts {
		g, err := pgn.One(text)
		if err != nil {
			t.Fatal(err)
		}
		out = append(out, g)
	}
	return out
}

func pgnOf(white, black, result, date, moves string) string {
	return fmt.Sprintf("[White %q]\n[Black %q]\n[Result %q]\n[UTCDate %q]\n[UTCTime \"12:00:00\"]\n\n%s %s\n",
		white, black, result, date, moves, result)
}

// validEvent checks an outbox envelope and its data against contracts/events.
func validEvent(t *testing.T, raw []byte) map[string]any {
	t.Helper()
	dir := os.Getenv("CONTRACTS_DIR")
	if dir == "" {
		dir = "/contracts"
	}
	var env map[string]any
	if err := json.Unmarshal(raw, &env); err != nil {
		t.Fatal(err)
	}
	c := jsonschema.NewCompiler()
	c.AssertFormat()
	for _, name := range []string{"envelope", env["type"].(string)} {
		s, err := c.Compile(filepath.Join(dir, "events", name+".schema.json"))
		if err != nil {
			t.Fatal(err)
		}
		v := any(env)
		if name != "envelope" {
			v = env["data"]
		}
		// Round-trip through JSON so numbers are what the validator expects.
		b, _ := json.Marshal(v)
		inst, _ := jsonschema.UnmarshalJSON(strings.NewReader(string(b)))
		if err := s.Validate(inst); err != nil {
			t.Fatalf("%s does not match its schema: %v\n%s", name, err, raw)
		}
	}
	return env
}

func TestSaveCountsDuplicatesAndWritesEvents(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	a := pgnOf("Alice", "Bob", "1-0", "2025.01.01", "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6")
	b := pgnOf("Bob", "Alice", "0-1", "2025.01.02", "1. d4 d5")

	first, err := db.SaveGames(ctx, owner, "pgn", nil, games(t, a, b))
	if err != nil {
		t.Fatal(err)
	}
	if len(first.Saved) != 2 || first.Duplicates != 0 {
		t.Fatalf("first save %+v", first)
	}
	if first.Saved[0].Opening == nil || !strings.Contains(*first.Saved[0].Opening, "Ruy Lopez") {
		t.Fatalf("opening %v", first.Saved[0].Opening)
	}
	again, err := db.SaveGames(ctx, owner, "pgn", nil, games(t, a))
	if err != nil {
		t.Fatal(err)
	}
	if len(again.Saved) != 0 || again.Duplicates != 1 {
		t.Fatalf("second save %+v", again)
	}
	// The same game is another player's own copy, not a duplicate.
	other, err := db.SaveGames(ctx, uuid.Must(uuid.NewV7()), "pgn", nil, games(t, a))
	if err != nil || len(other.Saved) != 1 {
		t.Fatalf("other owner %+v %v", other, err)
	}

	pending, err := db.Unpublished(ctx, 100)
	if err != nil {
		t.Fatal(err)
	}
	n := 0
	for _, e := range pending {
		env := validEvent(t, e.Envelope)
		data := env["data"].(map[string]any)
		if env["type"] == "game.saved" && data["user_id"] == owner.String() {
			n++
		}
	}
	if n != 2 {
		t.Fatalf("want 2 game.saved events for the owner, got %d", n)
	}
}

func TestSearchFiltersAndPages(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	_, err := db.SaveGames(ctx, owner, "pgn", nil, games(t,
		pgnOf("kingside_tal", "Guest", "1-0", "2025.03.01", "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6"),
		pgnOf("Guest", "kingside_tal", "1/2-1/2", "2025.03.02", "1. e4 c5 2. Nf3 d6"),
		pgnOf("kingside_tal", "Guest", "0-1", "2025.03.03", "1. d4 d5 2. c4 e6"),
		pgnOf("Guest", "Kingside_Tal", "0-1", "2025.03.04", "1. e4 e6 2. d4 d5"),
		pgnOf("Someone", "Else", "1-0", "2025.03.05", "1. c4 e5"),
	))
	if err != nil {
		t.Fatal(err)
	}
	all, next, err := db.Search(ctx, owner, store.Filter{Limit: 50})
	if err != nil || len(all) != 5 || next != "" {
		t.Fatalf("all %d next %q %v", len(all), next, err)
	}
	if all[0].White != "Someone" {
		t.Fatalf("newest first: got %s first", all[0].White)
	}
	cases := []struct {
		name string
		f    store.Filter
		want int
	}{
		{"player, any case", store.Filter{Player: "KINGSIDE_TAL"}, 4},
		{"wins", store.Filter{Player: "kingside_tal", Result: "win"}, 2},
		{"losses", store.Filter{Player: "kingside_tal", Result: "loss"}, 1},
		{"draws", store.Filter{Player: "kingside_tal", Result: "draw"}, 1},
		{"as black", store.Filter{Player: "kingside_tal", Color: "black"}, 2},
		{"eco letter: the Ruy Lopez and the French", store.Filter{ECO: "C"}, 2},
		{"words", store.Filter{Q: "sicilian"}, 1},
		{"words in two fields", store.Filter{Q: "tal ruy"}, 1},
		{"source", store.Filter{Source: "lichess"}, 0},
		{"dates", store.Filter{From: day(t, "2025-03-02"), To: day(t, "2025-03-03")}, 2},
	}
	for _, c := range cases {
		c.f.Limit = 50
		got, _, err := db.Search(ctx, owner, c.f)
		if err != nil || len(got) != c.want {
			t.Errorf("%s: got %d, want %d (%v)", c.name, len(got), c.want, err)
		}
	}
	// Pages of two, newest first, never repeating a game.
	seen := map[uuid.UUID]bool{}
	cursor := ""
	for page := 0; page < 3; page++ {
		got, nextCursor, err := db.Search(ctx, owner, store.Filter{Limit: 2, Cursor: cursor})
		if err != nil {
			t.Fatal(err)
		}
		for _, g := range got {
			if seen[g.ID] {
				t.Fatalf("game %s twice", g.ID)
			}
			seen[g.ID] = true
		}
		cursor = nextCursor
	}
	if len(seen) != 5 || cursor != "" {
		t.Fatalf("paged %d games, last cursor %q", len(seen), cursor)
	}
	if _, _, err := db.Search(ctx, owner, store.Filter{Limit: 2, Cursor: "garbage"}); !errors.Is(err, store.ErrBadCursor) {
		t.Fatalf("want ErrBadCursor, got %v", err)
	}
}

func day(t *testing.T, s string) *time.Time {
	t.Helper()
	d, err := time.Parse("2006-01-02", s)
	if err != nil {
		t.Fatal(err)
	}
	return &d
}

func TestGetIsOwnersOnly(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	res, err := db.SaveGames(ctx, owner, "pgn", nil, games(t, pgnOf("A", "B", "1-0", "2025.01.01", "1. e4 e5")))
	if err != nil {
		t.Fatal(err)
	}
	g, err := db.Get(ctx, owner, res.Saved[0].ID)
	if err != nil || !strings.Contains(g.PGN, "1. e4 e5") {
		t.Fatalf("get %+v %v", g, err)
	}
	if _, err := db.Get(ctx, uuid.Must(uuid.NewV7()), res.Saved[0].ID); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("another owner: want ErrNotFound, got %v", err)
	}
}

func TestImportLifecycle(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	job, created, err := db.CreateImport(ctx, owner, "lichess", "DrNykterstein", "", 100)
	if err != nil || !created || job.Status != "queued" {
		t.Fatalf("create %+v %v %v", job, created, err)
	}
	// The same import, any case, while it is live: the same job back.
	same, created, err := db.CreateImport(ctx, owner, "lichess", "drnykterstein", "", 100)
	if err != nil || created || same.ID != job.ID {
		t.Fatalf("again %+v %v %v", same, created, err)
	}
	ok, err := db.StartImport(ctx, job.ID)
	if err != nil || !ok {
		t.Fatalf("start %v %v", ok, err)
	}
	if ok, _ := db.StartImport(ctx, job.ID); ok {
		t.Fatal("a running import started twice")
	}
	if err := db.ImportProgress(ctx, job.ID, 10, 8, 2); err != nil {
		t.Fatal(err)
	}
	if err := db.FinishImport(ctx, job.ID, "done", ""); err != nil {
		t.Fatal(err)
	}
	got, err := db.GetImport(ctx, owner, job.ID)
	if err != nil || got.Status != "done" || got.Fetched != 10 || got.Saved != 8 || got.Duplicates != 2 || got.FinishedAt == nil {
		t.Fatalf("finished %+v %v", got, err)
	}
	if _, err := db.GetImport(ctx, uuid.Must(uuid.NewV7()), job.ID); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("another owner: want ErrNotFound, got %v", err)
	}
	// Once finished, the same username may be imported again.
	if _, created, err := db.CreateImport(ctx, owner, "lichess", "DrNykterstein", "", 100); err != nil || !created {
		t.Fatalf("re-import %v %v", created, err)
	}

	pending, err := db.Unpublished(ctx, 1000)
	if err != nil {
		t.Fatal(err)
	}
	kinds := map[string]int{}
	for _, e := range pending {
		env := validEvent(t, e.Envelope)
		if env["data"].(map[string]any)["user_id"] == owner.String() {
			kinds[e.Type]++
		}
	}
	if kinds["import.requested"] != 2 || kinds["game.imported"] != 1 {
		t.Fatalf("events %v", kinds)
	}
	ids := make([]uuid.UUID, 0, len(pending))
	for _, e := range pending {
		ids = append(ids, e.ID)
	}
	if err := db.MarkPublished(ctx, ids); err != nil {
		t.Fatal(err)
	}
	if left, _ := db.Unpublished(ctx, 1000); len(left) != 0 {
		t.Fatalf("%d events still unpublished", len(left))
	}
}

func TestProcessedOnce(t *testing.T) {
	ctx := context.Background()
	id := uuid.Must(uuid.NewV7())
	first, err := db.MarkProcessed(ctx, id)
	if err != nil || !first {
		t.Fatalf("first %v %v", first, err)
	}
	if again, _ := db.MarkProcessed(ctx, id); again {
		t.Fatal("an event handled twice")
	}
}

// Found by the code review, 2026-11-28.

func TestAStuckImportNeverBlocksTheUsername(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	job, _, err := db.CreateImport(ctx, owner, "lichess", "stuck_player", "", 10)
	if err != nil {
		t.Fatal(err)
	}
	if ok, _ := db.StartImport(ctx, job.ID); !ok {
		t.Fatal("not started")
	}
	// Still fresh: the same import comes back, and it is not stale.
	if again, created, _ := db.CreateImport(ctx, owner, "lichess", "stuck_player", "", 10); created || again.ID != job.ID {
		t.Fatal("a fresh live import was replaced")
	}
	if ended, _ := db.ExpireIfStale(ctx, job.ID); ended {
		t.Fatal("a fresh import was ended")
	}
	// Its worker died long ago: no progress for longer than StaleAfter.
	if err := db.Backdate(ctx, job.ID, store.StaleAfter+time.Minute); err != nil {
		t.Fatal(err)
	}
	next, created, err := db.CreateImport(ctx, owner, "lichess", "stuck_player", "", 10)
	if err != nil || !created || next.ID == job.ID {
		t.Fatalf("a new import: %v %v %v", next.ID, created, err)
	}
	old, _ := db.GetImport(ctx, owner, job.ID)
	if old.Status != "failed" || old.Error == nil || !strings.Contains(*old.Error, "stopped") {
		t.Fatalf("the stuck import: %+v", old)
	}
	// The stream's check ends one the same way.
	if err := db.Backdate(ctx, next.ID, store.StaleAfter+time.Minute); err != nil {
		t.Fatal(err)
	}
	if ended, err := db.ExpireIfStale(ctx, next.ID); err != nil || !ended {
		t.Fatalf("expire: %v %v", ended, err)
	}
}

func TestAtMostThreeLiveImports(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	for _, name := range []string{"one", "two", "three"} {
		if _, created, err := db.CreateImport(ctx, owner, "chesscom", name, "", 10); err != nil || !created {
			t.Fatalf("%s: %v %v", name, created, err)
		}
	}
	if _, _, err := db.CreateImport(ctx, owner, "chesscom", "four", "", 10); !errors.Is(err, store.ErrTooManyImports) {
		t.Fatalf("a fourth: want ErrTooManyImports, got %v", err)
	}
	// Asking again for one already live is not a new import.
	if _, created, err := db.CreateImport(ctx, owner, "chesscom", "two", "", 10); err != nil || created {
		t.Fatalf("again: %v %v", created, err)
	}
	// Someone else is not limited by you.
	if _, _, err := db.CreateImport(ctx, uuid.Must(uuid.NewV7()), "chesscom", "four", "", 10); err != nil {
		t.Fatal(err)
	}
}

func TestProcessedIsRead(t *testing.T) {
	ctx := context.Background()
	id := uuid.Must(uuid.NewV7())
	if done, _ := db.Processed(ctx, id); done {
		t.Fatal("processed before handling")
	}
	_, _ = db.MarkProcessed(ctx, id)
	if done, _ := db.Processed(ctx, id); !done {
		t.Fatal("not processed after handling")
	}
}

func TestPlayerStats(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	_, err := db.SaveGames(ctx, owner, "pgn", nil, games(t,
		pgnOf("Tal", "Botvinnik", "1-0", "1960.03.15", "1. e4 c6 2. d4 d5 3. e5 Bf5"),
		pgnOf("Botvinnik", "Tal", "1/2-1/2", "1960.03.17", "1. c4 Nf6 2. Nf3 e6"),
		pgnOf("tal", "Smyslov", "0-1", "1959.09.10", "1. e4 c6 2. d4 d5 3. e5 Bf5"),
		pgnOf("Petrosian", "Tal", "1-0", "1959.09.12", "1. d4 Nf6"),
		pgnOf("Petrosian", "Smyslov", "1-0", "1959.09.14", "1. d4 d5"), // not Tal's
	))
	if err != nil {
		t.Fatal(err)
	}
	st, err := db.PlayerStats(ctx, owner, "TAL")
	if err != nil {
		t.Fatal(err)
	}
	if st.Games != 4 || st.Player != "Tal" {
		t.Fatalf("games %d player %q (the newest game's spelling)", st.Games, st.Player)
	}
	if st.AsWhite != (store.Record{Wins: 1, Losses: 1}) || st.AsBlack != (store.Record{Draws: 1, Losses: 1}) {
		t.Fatalf("white %+v black %+v", st.AsWhite, st.AsBlack)
	}
	if len(st.Openings) == 0 || st.Openings[0].Games != 2 || st.Openings[0].ECO == nil || *st.Openings[0].ECO != "B12" ||
		st.Openings[0].Wins != 1 || st.Openings[0].Losses != 1 {
		t.Fatalf("openings %+v", st.Openings)
	}
	// With White Tal played only the Caro-Kann's B12 (twice); with Black the English and 1. d4 Nf6.
	if len(st.OpeningsWhite) != 1 || st.OpeningsWhite[0].Games != 2 || *st.OpeningsWhite[0].ECO != "B12" {
		t.Fatalf("openings with white %+v", st.OpeningsWhite)
	}
	if len(st.OpeningsBlack) != 2 || st.OpeningsBlack[0].Games != 1 || st.OpeningsBlack[1].Games != 1 {
		t.Fatalf("openings with black %+v", st.OpeningsBlack)
	}
	for _, o := range st.OpeningsBlack {
		if *o.ECO == "B12" {
			t.Fatalf("a white opening among black's: %+v", st.OpeningsBlack)
		}
	}
	none, err := db.PlayerStats(ctx, owner, "Fischer")
	if err != nil || none.Games != 0 || none.Player != "Fischer" || len(none.Openings) != 0 ||
		none.OpeningsWhite == nil || none.OpeningsBlack == nil {
		t.Fatalf("no games: %+v %v", none, err)
	}
}

func TestTenThousandGamesSearchFast(t *testing.T) {
	// M9's acceptance: a 10k-game library searches in under 200 ms on the server.
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	if err := db.Seed(ctx, owner, 10000); err != nil {
		t.Fatal(err)
	}
	searches := map[string]store.Filter{
		"newest":            {},
		"a player's wins":   {Player: "player7", Result: "win"},
		"words":             {Q: "najdorf rival3"},
		"an opening family": {ECO: "C"},
		"a date range":      {From: day(t, "2020-01-01"), To: day(t, "2100-01-01")},
		"blitz":             {Speed: "blitz"},
		"highest rated":     {Sort: "rating"},
		"longest":           {Sort: "longest"},
	}
	for name, f := range searches {
		f.Limit = 50
		start := time.Now()
		got, _, err := db.Search(ctx, owner, f)
		took := time.Since(start)
		if err != nil || len(got) == 0 {
			t.Fatalf("%s: %d games, %v", name, len(got), err)
		}
		if took > 200*time.Millisecond {
			t.Errorf("%s took %v, want under 200 ms", name, took)
		}
		start = time.Now()
		if _, err := db.Count(ctx, owner, f); err != nil {
			t.Fatal(err)
		}
		if took := time.Since(start); took > 200*time.Millisecond {
			t.Errorf("counting %s took %v, want under 200 ms", name, took)
		}
	}
	start := time.Now()
	if _, err := db.PlayerStats(ctx, owner, "player7"); err != nil {
		t.Fatal(err)
	}
	if took := time.Since(start); took > 200*time.Millisecond {
		t.Errorf("player stats took %v, want under 200 ms", took)
	}
}

const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"
const afterE4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -"

func TestMyGamesExplorer(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	_, err := db.SaveGames(ctx, owner, "pgn", nil, games(t,
		pgnOf("me", "a", "1-0", "2025.01.01", "1. e4 e5 2. Nf3"),
		pgnOf("b", "me", "0-1", "2025.01.02", "1. e4 c5"),
		pgnOf("me", "c", "1/2-1/2", "2025.01.03", "1. d4 d5"),
		// Nf3, Ng1 and back: the same move from the same position twice is one game, not two.
		pgnOf("me", "d", "1-0", "2025.01.04", "1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3"),
	))
	if err != nil {
		t.Fatal(err)
	}
	// Someone else's games are not yours.
	if _, err := db.SaveGames(ctx, uuid.Must(uuid.NewV7()), "pgn", nil, games(t, pgnOf("x", "y", "1-0", "2025.01.01", "1. e4 e5"))); err != nil {
		t.Fatal(err)
	}
	ex, err := db.MyExplorer(ctx, owner, start)
	if err != nil {
		t.Fatal(err)
	}
	// e4 won once each way, d4 drawn, Nf3 won by White.
	if ex.White != 2 || ex.Draws != 1 || ex.Black != 1 {
		t.Fatalf("totals %d/%d/%d", ex.White, ex.Draws, ex.Black)
	}
	if len(ex.Moves) != 3 || ex.Moves[0].UCI != "e2e4" || ex.Moves[0].White != 1 || ex.Moves[0].Black != 1 || ex.Moves[0].SAN != "e4" {
		t.Fatalf("moves %+v", ex.Moves)
	}
	if nf3 := ex.Moves[2]; nf3.UCI != "g1f3" || nf3.White != 1 {
		t.Fatalf("Nf3 counted once: %+v", nf3)
	}
	after, err := db.MyExplorer(ctx, owner, afterE4)
	if err != nil {
		t.Fatal(err)
	}
	if len(after.Top) != 2 || after.Top[0].White != "b" || after.Top[0].UCI != "c7c5" {
		t.Fatalf("top games, newest first, with the move played: %+v", after.Top)
	}
	none, _ := db.MyExplorer(ctx, uuid.Must(uuid.NewV7()), start)
	if len(none.Moves) != 0 || len(none.Top) != 0 {
		t.Fatalf("a stranger's explorer %+v", none)
	}
}

func TestOldGamesAreBackfilled(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	if _, err := db.SaveGames(ctx, owner, "pgn", nil, games(t, pgnOf("me", "a", "1-0", "2025.01.01", "1. e4 e5"))); err != nil {
		t.Fatal(err)
	}
	if err := db.Unindex(ctx, owner); err != nil {
		t.Fatal(err)
	}
	if ex, _ := db.MyExplorer(ctx, owner, start); len(ex.Moves) != 0 {
		t.Fatal("still indexed")
	}
	for {
		n, err := db.Backfill(ctx, 100)
		if err != nil {
			t.Fatal(err)
		}
		if n == 0 {
			break
		}
	}
	if ex, _ := db.MyExplorer(ctx, owner, start); len(ex.Moves) != 1 || ex.Moves[0].White != 1 {
		t.Fatalf("after the backfill %+v", ex.Moves)
	}
}

func TestPopularThisWeek(t *testing.T) {
	ctx := context.Background()
	game := store.Viewed{DB: "masters", ID: "popular1", White: "Carlsen, M.", Black: "Caruana, F.", Result: "1-0"}
	for _, viewer := range []uuid.UUID{uuid.Must(uuid.NewV7()), uuid.Must(uuid.NewV7())} {
		// Twice the same day is one view.
		for i := 0; i < 2; i++ {
			if err := db.RecordView(ctx, viewer, game); err != nil {
				t.Fatal(err)
			}
		}
	}
	other := store.Viewed{DB: "lichess", ID: "popular2", White: "a", Black: "b", Result: "*"}
	if err := db.RecordView(ctx, uuid.Must(uuid.NewV7()), other); err != nil {
		t.Fatal(err)
	}
	top, err := db.Popular(ctx, 7)
	if err != nil {
		t.Fatal(err)
	}
	if len(top) < 2 || top[0].ID != "popular1" || top[0].Views != 2 || top[0].White != "Carlsen, M." {
		t.Fatalf("%+v", top)
	}
}

// From the chess review: a game that left a position by two moves is one game there.
func TestAGameCountsOncePerPosition(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	if _, err := db.SaveGames(ctx, owner, "pgn", nil, games(t, pgnOf("me", "a", "1-0", "2025.01.01", "1. Nf3 Nf6 2. Ng1 Ng8 3. e4"))); err != nil {
		t.Fatal(err)
	}
	ex, err := db.MyExplorer(ctx, owner, start)
	if err != nil {
		t.Fatal(err)
	}
	if ex.White != 1 || len(ex.Moves) != 1 || ex.Moves[0].UCI != "g1f3" || len(ex.Top) != 1 {
		t.Fatalf("totals %d, moves %+v, top %d", ex.White, ex.Moves, len(ex.Top))
	}
}

func TestDeletingTakesGamesOffMyGames(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	res, err := db.SaveGames(ctx, owner, "pgn", nil, games(t,
		pgnOf("me", "a", "1-0", "2025.01.01", "1. e4 e5 2. Nf3"),
		pgnOf("b", "me", "0-1", "2025.01.02", "1. e4 c5"),
		pgnOf("me", "c", "1/2-1/2", "2025.01.03", "1. d4 d5"),
		pgnOf("c", "d", "*", "2025.01.04", "1. e4 e6"), // unfinished: counted nowhere
	))
	if err != nil || len(res.Saved) != 4 {
		t.Fatal(err)
	}
	before, _ := db.Storage(ctx, owner)
	if before.Games != 4 || before.Bytes <= 0 {
		t.Fatalf("storage %+v", before)
	}

	// One game: e4's white win comes off, e4 stays with the black win.
	if err := db.Delete(ctx, owner, res.Saved[0].ID); err != nil {
		t.Fatal(err)
	}
	ex, _ := db.MyExplorer(ctx, owner, start)
	// d4 and e4 have one game each now: a tie is ordered by move, d2d4 first.
	if ex.White != 0 || ex.Black != 1 || ex.Draws != 1 || len(ex.Moves) != 2 || ex.Moves[1].UCI != "e2e4" || ex.Moves[1].Black != 1 {
		t.Fatalf("after one: %d/%d/%d %+v", ex.White, ex.Draws, ex.Black, ex.Moves)
	}
	if err := db.Delete(ctx, owner, res.Saved[0].ID); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("deleted twice: %v", err)
	}
	// Someone else cannot delete it.
	if err := db.Delete(ctx, uuid.Must(uuid.NewV7()), res.Saved[1].ID); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("a stranger deleted a game: %v", err)
	}

	// One player's games (c, either colour): d4 goes, and the unfinished game too.
	n, err := db.DeleteGames(ctx, owner, "C")
	if err != nil || n != 2 {
		t.Fatalf("deleted %d, %v", n, err)
	}
	ex, _ = db.MyExplorer(ctx, owner, start)
	if len(ex.Moves) != 1 || ex.Moves[0].UCI != "e2e4" {
		t.Fatalf("after c: %+v", ex.Moves)
	}
	after, _ := db.MyExplorer(ctx, owner, afterE4)
	if len(after.Top) != 1 || after.Top[0].White != "b" {
		t.Fatalf("top games after c: %+v", after.Top)
	}

	// Everything: the explorer is empty, and nothing is left.
	if n, err := db.DeleteGames(ctx, owner, ""); err != nil || n != 1 {
		t.Fatalf("deleted %d, %v", n, err)
	}
	ex, _ = db.MyExplorer(ctx, owner, start)
	if len(ex.Moves) != 0 || ex.White+ex.Draws+ex.Black != 0 {
		t.Fatalf("after all: %+v", ex)
	}
	var left int
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM position_moves WHERE owner_id = $1)
		+ (SELECT count(*) FROM game_positions WHERE owner_id = $1)`, owner).Scan(&left); err != nil || left != 0 {
		t.Fatalf("%d index rows left, %v", left, err)
	}
	if st, _ := db.Storage(ctx, owner); st.Games != 0 || st.Bytes != 0 {
		t.Fatalf("storage %+v", st)
	}

	// Each delete wrote its games.deleted event, valid against the contract.
	rows, err := pool.Query(ctx, `SELECT envelope FROM outbox WHERE type = 'games.deleted' AND envelope->'data'->>'user_id' = $1`, owner.String())
	if err != nil {
		t.Fatal(err)
	}
	envs, _ := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if len(envs) != 3 {
		t.Fatalf("%d games.deleted events", len(envs))
	}
	for _, e := range envs {
		validEvent(t, e)
	}
}

func TestPlayerStatsNameTheAccounts(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	otb := "[White \"Carlsen, Magnus\"]\n[Black \"Caruana, Fabiano\"]\n[Result \"1-0\"]\n[WhiteFideId \"1503014\"]\n[BlackFideId \"2020009\"]\n\n1. e4 e5 1-0\n"
	if _, err := db.SaveGames(ctx, owner, "otb", nil, games(t, otb)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.SaveGames(ctx, owner, "chesscom", nil, games(t, pgnOf("Hikaru", "someone", "1-0", "2025.01.01", "1. d4"))); err != nil {
		t.Fatal(err)
	}
	st, _ := db.PlayerStats(ctx, owner, "caruana, fabiano")
	if st.FideID == nil || *st.FideID != "2020009" || st.ChessCom != nil {
		t.Fatalf("caruana %+v", st)
	}
	st, _ = db.PlayerStats(ctx, owner, "hikaru")
	if st.FideID != nil || st.ChessCom == nil || *st.ChessCom != "Hikaru" {
		t.Fatalf("hikaru %+v", st)
	}
}

// tagged is a game with these extra tags (TimeControl, WhiteElo…) and moves.
func tagged(date, moves string, tags ...string) string {
	var b strings.Builder
	b.WriteString("[White \"A\"]\n[Black \"B\"]\n[Result \"1-0\"]\n[UTCDate \"" + date + "\"]\n[UTCTime \"12:00:00\"]\n")
	for i := 0; i+1 < len(tags); i += 2 {
		fmt.Fprintf(&b, "[%s %q]\n", tags[i], tags[i+1])
	}
	return b.String() + "\n" + moves + " 1-0\n"
}

func TestSearchBySpeedSortedAndCounted(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	_, err := db.SaveGames(ctx, owner, "pgn", nil, games(t,
		tagged("2025.01.01", "1. e4", "TimeControl", "60+0", "WhiteElo", "1500", "BlackElo", "1700"),                        // bullet, 1600
		tagged("2025.01.02", "1. e4 e5", "TimeControl", "180+2", "WhiteElo", "2000"),                                        // blitz, 2000 (one rating)
		tagged("2025.01.03", "1. e4 e5 2. Nf3", "TimeControl", "600+5", "WhiteElo", "2800", "BlackElo", "2700"),             // rapid, 2750
		tagged("2025.01.04", "1. d4", "TimeControl", "40/5400+30:1800+30"),                                                  // classical, unrated
		tagged("2025.01.05", "1. d4 d5", "TimeControl", "1/86400", "WhiteElo", "1200", "BlackElo", "1200"),                  // correspondence, 1200
		tagged("2025.01.06", "1. c4 e5 2. Nc3 Nf6 3. g3", "TimeControl", "5400+30", "WhiteElo", "2400", "BlackElo", "2400"), // classical, 2400
		tagged("2025.01.07", "1. c4"), // no time control
	))
	if err != nil {
		t.Fatal(err)
	}
	speeds := map[string]int{"bullet": 1, "blitz": 1, "rapid": 1, "classical": 2, "correspondence": 1}
	for speed, want := range speeds {
		f := store.Filter{Speed: speed, Limit: 50}
		got, _, err := db.Search(ctx, owner, f)
		if err != nil || len(got) != want {
			t.Errorf("%s: got %d, want %d (%v)", speed, len(got), want, err)
		}
		for _, g := range got {
			if g.Speed == nil || *g.Speed != speed {
				t.Errorf("%s: a card says %v", speed, g.Speed)
			}
		}
		if n, err := db.Count(ctx, owner, f); err != nil || n != want {
			t.Errorf("%s: counted %d, want %d (%v)", speed, n, want, err)
		}
	}
	if n, err := db.Count(ctx, owner, store.Filter{}); err != nil || n != 7 {
		t.Errorf("all: counted %d (%v)", n, err)
	}

	// Each order, read two cards a page, gives every game once in its order.
	orders := map[string]string{
		"newest":   "01-07 01-06 01-05 01-04 01-03 01-02 01-01",
		"oldest":   "01-01 01-02 01-03 01-04 01-05 01-06 01-07",
		"rating":   "01-03 01-06 01-02 01-01 01-05 01-07 01-04", // unrated last, newest first among them
		"longest":  "01-06 01-03 01-05 01-02 01-07 01-04 01-01",
		"shortest": "01-01 01-04 01-07 01-02 01-05 01-03 01-06",
	}
	for sort, want := range orders {
		var got []string
		cursor := ""
		for page := 0; page < 10; page++ {
			list, next, err := db.Search(ctx, owner, store.Filter{Sort: sort, Limit: 2, Cursor: cursor})
			if err != nil {
				t.Fatalf("%s: %v", sort, err)
			}
			for _, g := range list {
				got = append(got, g.PlayedAt.Format("01-02"))
			}
			if cursor = next; cursor == "" {
				break
			}
		}
		if strings.Join(got, " ") != want {
			t.Errorf("%s: got %v, want %s", sort, got, want)
		}
	}
	// A cursor belongs to its order.
	_, next, err := db.Search(ctx, owner, store.Filter{Sort: "rating", Limit: 2})
	if err != nil || next == "" {
		t.Fatal(err)
	}
	if _, _, err := db.Search(ctx, owner, store.Filter{Sort: "oldest", Limit: 2, Cursor: next}); !errors.Is(err, store.ErrBadCursor) {
		t.Errorf("a rating cursor with oldest: %v", err)
	}
}

// Broadcasts write their time controls for people: minutes, then seconds a move.
func TestSpeedFromTimeControls(t *testing.T) {
	ctx := context.Background()
	for tc, want := range map[string]string{
		"60+0": "bullet", "180+2": "blitz", "600+5": "rapid", "1500": "classical", "5400+30": "classical",
		"40/5400+30:1800+30": "classical", "1/86400": "correspondence", "-": "correspondence",
		"3 mins +2 secs increment":   "blitz",
		"15 mins + 10 sec increment": "rapid",
		"15 min + 10 s":              "rapid",
		"15 + 10":                    "rapid",
		`15' + 10" per move`:         "rapid",
		"25 minutes":                 "classical",
		"90 minutes for 40 moves + 30 minutes for the rest of the game + 30 seconds per move from move one.": "classical",
		"G/90": "", "?": "", "": "",
	} {
		got, err := db.SpeedOf(ctx, &tc, "lichess")
		if err != nil {
			t.Fatalf("%q: %v", tc, err)
		}
		if g := ptrValue(got); g != want {
			t.Errorf("%q: got %q, want %q", tc, g, want)
		}
	}
	if got, err := db.SpeedOf(ctx, nil, "lichess"); err != nil || got != nil {
		t.Errorf("no time control: %v %v", got, err)
	}
	// Over the board a small base is minutes: 3+2 is blitz there, not 3 seconds.
	for _, c := range []struct{ tc, source, want string }{
		{"3+2", "otb", "blitz"}, {"10+5", "otb", "rapid"}, {"90+30", "otb", "classical"},
		{"60+1", "otb", "bullet"}, {"180+2", "otb", "blitz"}, {"600", "otb", "rapid"},
		{"15+0", "lichess", "bullet"}, {"90+30", "lichess", "rapid"},
	} {
		got, err := db.SpeedOf(ctx, &c.tc, c.source)
		if err != nil || ptrValue(got) != c.want {
			t.Errorf("%s from %s: got %q, want %q (%v)", c.tc, c.source, ptrValue(got), c.want, err)
		}
	}
}

func ptrValue(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// Migration 0008 dates games saved before dashed days were read, and leaves an impossible day.
func TestDashedDatesAreReadForOldGames(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	if _, err := db.SaveGames(ctx, owner, "pgn", nil, games(t,
		"[White \"a\"]\n[Black \"b\"]\n[Result \"1-0\"]\n[Date \"2024-12-31\"]\n\n1. e4 1-0\n",
		"[White \"c\"]\n[Black \"d\"]\n[Result \"1-0\"]\n[Date \"2024-02-30\"]\n\n1. d4 1-0\n",
	)); err != nil {
		t.Fatal(err)
	}
	if err := db.Undate(ctx, owner); err != nil {
		t.Fatal(err)
	}
	if err := db.RunMigrationSQL(ctx, "0008_dashed_dates.up.sql"); err != nil {
		t.Fatal(err)
	}
	list, _, err := db.Search(ctx, owner, store.Filter{Sort: "oldest", Limit: 10})
	if err != nil || len(list) != 2 {
		t.Fatalf("%d %v", len(list), err)
	}
	dated := 0
	for _, g := range list {
		if g.PlayedAt != nil {
			dated++
			if g.PlayedAt.Format("2006-01-02") != "2024-12-31" {
				t.Errorf("read %v", g.PlayedAt)
			}
		}
	}
	if dated != 1 {
		t.Errorf("%d dated, want 1", dated)
	}
}

func TestAReviewIsFiledOnItsGame(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	res, err := db.SaveGames(ctx, owner, "pgn", nil, games(t,
		pgnOf("A", "B", "1-0", "2025.01.01", "1. e4 e5"), pgnOf("A", "C", "0-1", "2025.01.02", "1. d4 d5")))
	if err != nil {
		t.Fatal(err)
	}
	reviewed, other := res.Saved[0].ID, res.Saved[1].ID
	white := 84.4
	r := store.Review{ID: uuid.Must(uuid.NewV7()), WhiteAccuracy: &white}
	event := uuid.Must(uuid.NewV7())
	if ok, err := db.SetReview(ctx, event, owner, reviewed, r); !ok || err != nil {
		t.Fatalf("set: %v %v", ok, err)
	}
	// The same event again changes nothing, even if a newer one was filed meanwhile.
	newer := 90.0
	if ok, _ := db.SetReview(ctx, uuid.Must(uuid.NewV7()), owner, reviewed, store.Review{ID: r.ID, WhiteAccuracy: &newer}); !ok {
		t.Fatal("a newer event was not filed")
	}
	if ok, err := db.SetReview(ctx, event, owner, reviewed, r); ok || err != nil {
		t.Fatalf("the same event again: %v %v", ok, err)
	}
	if ok, _ := db.SetReview(ctx, uuid.Must(uuid.NewV7()), uuid.Must(uuid.NewV7()), other, r); ok {
		t.Fatal("another owner's game was filed")
	}
	g, err := db.Get(ctx, owner, reviewed)
	if err != nil || g.Review == nil || g.Review.ID != r.ID || *g.Review.WhiteAccuracy != 90 || g.Review.BlackAccuracy != nil {
		t.Fatalf("get %+v %v", g.Review, err)
	}
	for want, ids := range map[bool][]uuid.UUID{true: {reviewed}, false: {other}} {
		list, _, err := db.Search(ctx, owner, store.Filter{Reviewed: &want})
		if err != nil || len(list) != 1 || list[0].ID != ids[0] {
			t.Fatalf("reviewed=%v: %v %v", want, list, err)
		}
	}
	if list, _, _ := db.Search(ctx, owner, store.Filter{}); len(list) != 2 || (list[0].Review == nil) == (list[1].Review == nil) {
		t.Fatalf("both, one reviewed: %+v", list)
	}
}

func TestCountriesOfOpponentsAndPlayers(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	save := func(source string, texts ...string) {
		t.Helper()
		if _, err := db.SaveGames(ctx, owner, source, nil, games(t, texts...)); err != nil {
			t.Fatal(err)
		}
	}
	save("lichess", pgnOf("Me", "Nor1", "1-0", "2025.01.01", "1. e4"), pgnOf("Nor2", "me", "1/2-1/2", "2025.01.02", "1. d4"),
		pgnOf("Ghost", "Me", "1-0", "2025.01.03", "1. c4"))
	save("chesscom", pgnOf("Me", "Usa1", "0-1", "2025.01.04", "1. e4"))
	save("otb", "[White \"Me\"]\n[Black \"Caruana, Fabiano\"]\n[Result \"1-0\"]\n[BlackFideId \"2020009\"]\n\n1. e4 e5 1-0\n")

	missing := func(site string) []string {
		t.Helper()
		keys, err := db.MissingCountries(ctx, site, 100)
		if err != nil {
			t.Fatal(err)
		}
		return keys
	}
	if keys := missing("lichess"); !containsAll(keys, "me", "nor1", "nor2", "ghost") {
		t.Fatalf("lichess keys %v", keys)
	}
	if keys := missing("fide"); !containsAll(keys, "2020009") {
		t.Fatalf("fide keys %v", keys)
	}
	no, us := "NO", "US"
	for site, found := range map[string]map[string]*string{
		"lichess":  {"me": nil, "nor1": &no, "nor2": &no},
		"chesscom": {"me": nil, "usa1": &us},
		"fide":     {"2020009": &us},
	} {
		if err := db.SetCountries(ctx, site, found); err != nil {
			t.Fatal(err)
		}
	}
	if keys := missing("lichess"); containsAll(keys, "nor1") || !containsAll(keys, "ghost") {
		t.Fatalf("looked up again or forgotten: %v", keys)
	}
	// A failed look-up waits its turn, and never undoes a country found.
	if err := db.RetryCountries(ctx, "lichess", []string{"ghost", "nor1"}, time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if keys := missing("lichess"); containsAll(keys, "ghost") || containsAll(keys, "nor1") {
		t.Fatalf("tried again too soon: %v", keys)
	}
	if err := db.RetryCountries(ctx, "lichess", []string{"ghost"}, time.Now().Add(-time.Minute)); err != nil {
		t.Fatal(err)
	}
	if keys := missing("lichess"); !containsAll(keys, "ghost") {
		t.Fatalf("never tried again: %v", keys)
	}

	st, err := db.PlayerStats(ctx, owner, "me")
	if err != nil {
		t.Fatal(err)
	}
	want := []store.CountryStats{
		{Country: "NO", Games: 2, Wins: 1, Draws: 1},
		{Country: "US", Games: 2, Wins: 1, Losses: 1},
	}
	if fmt.Sprint(st.Countries) != fmt.Sprint(want) || st.CountriesUnknown != 1 {
		t.Fatalf("countries %+v, unknown %d", st.Countries, st.CountriesUnknown)
	}

	sh, err := db.Shelves(ctx, owner, []string{"me"}, "")
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(sh.Countries) != "[{NO 2} {US 2}]" {
		t.Fatalf("countries %+v", sh.Countries)
	}
	sh, err = db.Shelves(ctx, owner, []string{"me"}, "US")
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, p := range sh.Players {
		if p.Country == nil || *p.Country != "US" {
			t.Fatalf("player %+v", p)
		}
		names = append(names, p.Name)
	}
	if len(names) != 2 || !containsAll(names, "Usa1", "Caruana, Fabiano") {
		t.Fatalf("US players %v", names)
	}
}

func containsAll(list []string, want ...string) bool {
	for _, w := range want {
		found := false
		for _, v := range list {
			found = found || v == w
		}
		if !found {
			return false
		}
	}
	return true
}
