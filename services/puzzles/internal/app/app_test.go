package app_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/testcontainers/testcontainers-go"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/app"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/auth"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/store"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/testdata"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/seed"
)

var (
	api     *httptest.Server
	signKey *rsa.PrivateKey
	db      *store.Store
	verify  *auth.Verifier
)

type upBroker struct{}

func (upBroker) Ping() error { return nil }

type downBroker struct{}

func (downBroker) Ping() error { return errors.New("rabbitmq connection closed") }

func TestMain(m *testing.M) { os.Exit(run(m)) }

func run(m *testing.M) int {
	ctx := context.Background()
	pg, err := tcpostgres.Run(ctx, "postgres:19.0-trixie", tcpostgres.WithDatabase("puzzles"),
		tcpostgres.WithUsername("puzzles"), tcpostgres.WithPassword("puzzles"), tcpostgres.BasicWaitStrategies())
	if err != nil {
		fmt.Println("postgres:", err)
		return 1
	}
	defer func() { _ = testcontainers.TerminateContainer(pg) }()
	url, _ := pg.ConnectionString(ctx, "sslmode=disable")
	if err := store.Migrate(url); err != nil {
		fmt.Println(err)
		return 1
	}
	if db, err = store.Open(ctx, url); err != nil {
		fmt.Println(err)
		return 1
	}
	defer db.Close()
	ps, err := seed.Read(testdata.Sample)
	if err != nil {
		fmt.Println(err)
		return 1
	}
	if _, err := db.Load(ctx, testdata.Sample, ps); err != nil {
		fmt.Println(err)
		return 1
	}

	signKey, _ = rsa.GenerateKey(rand.Reader, 2048)
	jwks := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kty": "RSA", "kid": "k1", "use": "sig", "alg": "RS256",
			"n": base64.RawURLEncoding.EncodeToString(signKey.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(signKey.E)).Bytes()),
		}}})
	}))
	defer jwks.Close()
	verifier, err := auth.NewVerifier(ctx, jwks.URL, "royale-gambit")
	verify = verifier
	if err != nil {
		fmt.Println(err)
		return 1
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	api = httptest.NewServer(app.New(app.Options{Service: "puzzles", Store: db, Broker: upBroker{}, Verifier: verifier, Log: log}))
	defer api.Close()
	return m.Run()
}

func token(t *testing.T, sub uuid.UUID) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"sub": sub.String(), "iss": "royale-gambit", "role": "guest", "exp": time.Now().Add(time.Hour).Unix(),
	})
	tok.Header["kid"] = "k1"
	s, err := tok.SignedString(signKey)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// call sends a request as user (uuid.Nil: no token) and decodes the JSON answer into out.
func call(t *testing.T, user uuid.UUID, method, path, body string, out any) int {
	t.Helper()
	req, _ := http.NewRequest(method, api.URL+path, strings.NewReader(body))
	if user != uuid.Nil {
		req.Header.Set("Authorization", "Bearer "+token(t, user))
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if out != nil && len(raw) > 0 {
		if err := json.Unmarshal(raw, out); err != nil {
			t.Fatalf("%s %s: %v: %s", method, path, err, raw)
		}
	}
	return resp.StatusCode
}

type result struct {
	Correct      bool `json:"correct"`
	Rated        bool `json:"rated"`
	RatingBefore int  `json:"rating_before"`
	Rating       struct {
		Rating      int  `json:"rating"`
		Provisional bool `json:"provisional"`
	} `json:"rating"`
	Streak   int      `json:"streak"`
	Solution []string `json:"solution"`
}

func attempt(t *testing.T, user uuid.UUID, id, body string) result {
	t.Helper()
	var r result
	if code := call(t, user, "POST", "/v1/puzzles/"+id+"/attempts", body, &r); code != 200 {
		t.Fatalf("attempt %s %s: %d", id, body, code)
	}
	return r
}

func TestHealthAndAuth(t *testing.T) {
	if code := call(t, uuid.Nil, "GET", "/health/ready", "", nil); code != 200 {
		t.Fatalf("ready: %d", code)
	}
	if code := call(t, uuid.Nil, "GET", "/v1/puzzles/next", "", nil); code != 401 {
		t.Fatalf("no token: %d", code)
	}
	if code := call(t, uuid.Must(uuid.NewV7()), "DELETE", "/v1/puzzles/me", "", nil); code != 405 {
		t.Fatalf("wrong method: %d", code)
	}
}

func TestInvalidInput(t *testing.T) {
	u := uuid.Must(uuid.NewV7())
	for _, c := range []struct{ method, path, body string }{
		{"GET", "/v1/puzzles/next?theme=a-b", ""},
		{"GET", "/v1/puzzles/daily?date=2026-2-1", ""},
		{"GET", "/v1/puzzles/me/history?days=0", ""},
		{"POST", "/v1/puzzles/smp01/attempts", `{}`},
		{"POST", "/v1/puzzles/smp01/attempts", `{"moves":["Rd8"]}`},
		{"POST", "/v1/puzzles/smp01/attempts", `{"moves":[],"extra":1}`},
		{"POST", "/v1/puzzles/smp01/attempts", `{"moves":[],"solution_shown":null}`},
		{"POST", "/v1/puzzles/smp01/attempts", `{"moves":["d1d8","g1f1"]}`},
		{"POST", "/v1/puzzles/x/attempts", `{"moves":[]}`},
		{"GET", "/v1/puzzles/next?min=1200&max=1000", ""},
		{"GET", "/v1/puzzles/next?max=5000", ""},
		{"GET", "/v1/puzzles/next?max=0", ""},
		{"GET", "/v1/puzzles/me/daily", ""},
		{"GET", "/v1/puzzles/me/daily?month=2026-13", ""},
		{"GET", "/v1/puzzles/me/daily?month=2026-1", ""},
		{"POST", "/v1/puzzles/runs", `{"mode":"storm","score":1,"mistakes":0,"best_combo":1,"duration_ms":1}`},
		{"GET", "/v1/puzzles/run?count=0", ""},
		{"POST", "/v1/puzzles/runs", `{"id":"0193f5c4-0000-7000-8000-00000000000a","mode":"blitz","score":1,"mistakes":0,"best_combo":1,"duration_ms":1}`},
		{"POST", "/v1/puzzles/runs", `{"id":"0193f5c4-0000-7000-8000-00000000000a","mode":"storm","score":null,"mistakes":0,"best_combo":1,"duration_ms":1}`},
		{"POST", "/v1/puzzles/runs", `{"id":"0193f5c4-0000-7000-8000-00000000000a","mode":"rush","score":101,"mistakes":0,"best_combo":1,"duration_ms":1}`},
	} {
		var p map[string]any
		if code := call(t, u, c.method, c.path, c.body, &p); code != 400 || !strings.HasSuffix(p["type"].(string), "invalid-request") {
			t.Errorf("%s %s %s: %d %v", c.method, c.path, c.body, code, p)
		}
	}
	if code := call(t, u, "POST", "/v1/puzzles/zzzzz/attempts", `{"moves":[]}`, nil); code != 404 {
		t.Errorf("unknown puzzle: %d", code)
	}
}

func TestNextGivesUntriedPuzzlesThenNone(t *testing.T) {
	u := uuid.Must(uuid.NewV7())
	seen := map[string]bool{}
	for range 5 {
		var p struct {
			ID     string   `json:"id"`
			Number int      `json:"number"`
			Moves  []string `json:"moves"`
		}
		if code := call(t, u, "GET", "/v1/puzzles/next", "", &p); code != 200 || p.Number < 1 || len(p.Moves) < 2 {
			t.Fatalf("next: %d %+v", code, p)
		}
		if seen[p.ID] {
			t.Fatalf("%s given twice", p.ID)
		}
		seen[p.ID] = true
		attempt(t, u, p.ID, `{"moves":[],"solution_shown":true}`)
	}
	var prob map[string]any
	if code := call(t, u, "GET", "/v1/puzzles/next", "", &prob); code != 404 || !strings.HasSuffix(prob["type"].(string), "no-puzzles") {
		t.Fatalf("all tried: %d %v", code, prob)
	}
	var fork struct{ ID string }
	if code := call(t, uuid.Must(uuid.NewV7()), "GET", "/v1/puzzles/next?theme=fork", "", &fork); code != 200 || fork.ID != "smp04" {
		t.Fatalf("theme fork: %d %+v", code, fork)
	}
}

func TestDailyIsTheSameForEveryone(t *testing.T) {
	var a, b struct {
		Date   string `json:"date"`
		Puzzle struct{ ID string }
	}
	call(t, uuid.Must(uuid.NewV7()), "GET", "/v1/puzzles/daily?date=2026-12-04", "", &a)
	call(t, uuid.Must(uuid.NewV7()), "GET", "/v1/puzzles/daily?date=2026-12-04", "", &b)
	if a.Puzzle.ID == "" || a != b || a.Date != "2026-12-04" {
		t.Fatalf("%+v %+v", a, b)
	}
	// The pool is the popular puzzles from 1200 to 2000: smp04 and smp05 in the sample.
	for d := 1; d <= 10; d++ {
		call(t, uuid.Must(uuid.NewV7()), "GET", fmt.Sprintf("/v1/puzzles/daily?date=2026-01-%02d", d), "", &a)
		if a.Puzzle.ID != "smp04" && a.Puzzle.ID != "smp05" {
			t.Fatalf("daily %s is not in the pool", a.Puzzle.ID)
		}
	}
}

// The calendar: every day of the month, each with that date's daily puzzle and the player's result.
func TestDailyCalendar(t *testing.T) {
	u := uuid.Must(uuid.NewV7())
	type day struct {
		Date   string
		Puzzle struct {
			ID    string
			Moves []string
		}
		State string
	}
	var month struct {
		Month string
		Days  []day
	}
	read := func() {
		if code := call(t, u, "GET", "/v1/puzzles/me/daily?month=2026-02", "", &month); code != 200 || month.Month != "2026-02" || len(month.Days) != 28 {
			t.Fatalf("february: %d %s, %d days", code, month.Month, len(month.Days))
		}
	}
	read()
	var solve, miss *day
	for i, d := range month.Days {
		var one struct{ Puzzle struct{ ID string } }
		call(t, u, "GET", "/v1/puzzles/daily?date="+d.Date, "", &one)
		if d.Date != fmt.Sprintf("2026-02-%02d", i+1) || d.Puzzle.ID != one.Puzzle.ID || d.State != "untried" {
			t.Fatalf("day %d: %+v, the daily is %s", i+1, d, one.Puzzle.ID)
		}
		switch {
		case solve == nil:
			solve = &month.Days[i]
		case miss == nil && d.Puzzle.ID != solve.Puzzle.ID:
			miss = &month.Days[i]
		}
	}
	if miss == nil {
		t.Fatal("february has one puzzle only")
	}
	var line []string
	for k := 1; k < len(solve.Puzzle.Moves); k += 2 {
		line = append(line, solve.Puzzle.Moves[k])
	}
	body, _ := json.Marshal(map[string]any{"moves": line})
	attempt(t, u, solve.Puzzle.ID, string(body))
	attempt(t, u, miss.Puzzle.ID, `{"moves":[],"solution_shown":true}`)
	solved, missed := solve.Puzzle.ID, miss.Puzzle.ID
	read()
	for _, d := range month.Days {
		want := map[string]string{solved: "solved", missed: "missed"}[d.Puzzle.ID]
		if want == "" {
			want = "untried"
		}
		if d.State != want {
			t.Fatalf("%s (%s): %s, want %s", d.Date, d.Puzzle.ID, d.State, want)
		}
	}
}

func TestAttemptsRateOnceAndStreak(t *testing.T) {
	u := uuid.Must(uuid.NewV7())
	first := attempt(t, u, "smp02", `{"moves":["e1e8"]}`) // an alternative mate
	if !first.Correct || !first.Rated || first.RatingBefore != 1500 || first.Rating.Rating <= 1500 ||
		!first.Rating.Provisional || first.Streak != 1 || len(first.Solution) != 2 {
		t.Fatalf("first: %+v", first)
	}
	// A first solve moves a new player a measured step, not the 85 points a deviation of 200 gave.
	if gain := first.Rating.Rating - 1500; gain > 40 {
		t.Fatalf("a first solve gained %d", gain)
	}
	if again := attempt(t, u, "smp02", `{"moves":["e1e8"]}`); !reflect.DeepEqual(again, first) {
		t.Fatalf("the same request again: %+v, want %+v", again, first)
	}
	later := attempt(t, u, "smp02", `{"moves":["d1d7"]}`)
	if later.Correct || later.Rated || later.Rating.Rating != first.Rating.Rating {
		t.Fatalf("a later try changes nothing: %+v", later)
	}

	second := attempt(t, u, "smp05", `{"moves":["d2d8","d1d8"]}`)
	if !second.Correct || second.Streak != 2 {
		t.Fatalf("second: %+v", second)
	}
	hinted := attempt(t, u, "smp03", `{"moves":["e7e8r"],"hint":true}`)
	if !hinted.Correct || hinted.Rated || hinted.Streak != 0 || hinted.Rating.Rating != second.Rating.Rating {
		t.Fatalf("hinted: unrated, the streak ends: %+v", hinted)
	}
	failed := attempt(t, u, "smp04", `{"moves":["d5e7","e7g6"]}`)
	if failed.Correct || !failed.Rated || failed.Rating.Rating >= failed.RatingBefore {
		t.Fatalf("failed: %+v", failed)
	}

	var rec struct {
		Rating struct{ Rating int }
		Peak   *struct {
			Value int
			At    time.Time
		}
		Streak        int
		LongestStreak *struct{ Value int } `json:"longest_streak"`
		Solved        int
		Failed        int
		Recent        []struct {
			PuzzleID     string `json:"puzzle_id"`
			Number       int
			Rated        bool
			RatingChange int `json:"rating_change"`
		}
	}
	if code := call(t, u, "GET", "/v1/puzzles/me", "", &rec); code != 200 {
		t.Fatal(code)
	}
	if rec.Rating.Rating != failed.Rating.Rating || rec.Peak == nil || rec.Peak.Value != second.Rating.Rating ||
		rec.Streak != 0 || rec.LongestStreak == nil || rec.LongestStreak.Value != 2 || rec.Solved != 3 || rec.Failed != 1 {
		t.Fatalf("record %+v", rec)
	}
	if len(rec.Recent) != 4 || rec.Recent[0].PuzzleID != "smp04" || rec.Recent[0].RatingChange >= 0 || rec.Recent[1].Rated {
		t.Fatalf("recent %+v", rec.Recent)
	}

	var hist []struct {
		Date   string
		Rating int
	}
	if code := call(t, u, "GET", "/v1/puzzles/me/history", "", &hist); code != 200 || len(hist) != 1 ||
		hist[0].Rating != failed.Rating.Rating || hist[0].Date != time.Now().UTC().Format(time.DateOnly) {
		t.Fatalf("history %d %+v", code, hist)
	}

	var fresh struct {
		Rating struct{ Rating int }
		Peak   any
		Recent []any
	}
	call(t, uuid.Must(uuid.NewV7()), "GET", "/v1/puzzles/me", "", &fresh)
	if fresh.Rating.Rating != 1500 || fresh.Peak != nil || fresh.Recent == nil {
		t.Fatalf("a new player: %+v", fresh)
	}
}

func TestEventsMatchTheirSchema(t *testing.T) {
	u := uuid.Must(uuid.NewV7())
	attempt(t, u, "smp01", `{"moves":["d1d8"]}`)
	events, err := db.Unpublished(context.Background(), 1000)
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(testdata.Contracts(t), "events")
	c := jsonschema.NewCompiler()
	c.AssertFormat()
	envSchema, err := c.Compile(filepath.Join(dir, "envelope.schema.json"))
	if err != nil {
		t.Fatal(err)
	}
	dataSchema, err := c.Compile(filepath.Join(dir, "puzzle.attempted.schema.json"))
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, e := range events {
		var env map[string]any
		if err := json.Unmarshal(e.Envelope, &env); err != nil {
			t.Fatal(err)
		}
		for schema, v := range map[*jsonschema.Schema]any{envSchema: env, dataSchema: env["data"]} {
			b, _ := json.Marshal(v)
			inst, _ := jsonschema.UnmarshalJSON(bytes.NewReader(b))
			if err := schema.Validate(inst); err != nil {
				t.Fatalf("%v\n%s", err, e.Envelope)
			}
		}
		found = found || env["data"].(map[string]any)["user_id"] == u.String()
	}
	if !found {
		t.Fatal("no puzzle.attempted event for the attempt")
	}
}

func TestSeedNumbersMatchTheStarterPackAndLoadOnce(t *testing.T) {
	ctx := context.Background()
	if shipped, err := seed.Puzzles(); err != nil || len(shipped) == 0 {
		t.Fatalf("the shipped seed: %d puzzles (%v)", len(shipped), err)
	}
	ps, err := seed.Read(testdata.Sample)
	if err != nil {
		t.Fatal(err)
	}
	for i, p := range ps {
		got, err := db.Get(ctx, p.ID)
		if err != nil || got.Number != i+1 {
			t.Fatalf("%s: number %d (%v), want its place in the seed, %d", p.ID, got.Number, err, i+1)
		}
	}
	if added, err := db.Load(ctx, testdata.Sample, ps); err != nil || added != 0 {
		t.Fatalf("the same seed again added %d (%v)", added, err)
	}
}

// A puzzle the engine check rejected stays in the set but is no longer given out; taken off the
// list, it is again.
func TestRejectedPuzzlesAreNotGivenOut(t *testing.T) {
	ctx := context.Background()
	u := uuid.Must(uuid.NewV7())
	if n, err := db.Reject(ctx, []string{"smp04"}); err != nil || n != 1 {
		t.Fatalf("reject: %d %v", n, err)
	}
	defer func() { _, _ = db.Reject(ctx, nil) }()
	if code := call(t, u, "GET", "/v1/puzzles/next?min=1200&max=1400", "", nil); code != 404 {
		t.Fatalf("the level's only puzzle is rejected: %d", code)
	}
	var run []struct {
		ID string `json:"id"`
	}
	call(t, u, "GET", "/v1/puzzles/run?count=10", "", &run)
	for _, p := range run {
		if p.ID == "smp04" {
			t.Fatalf("a run gave the rejected puzzle: %+v", run)
		}
	}
	if _, err := db.Get(ctx, "smp04"); err != nil {
		t.Fatalf("it stays in the set: %v", err)
	}
	// A rejected daily puzzle gives way to the next one of the pool, for that day only.
	day, _ := db.Daily(ctx, "2026-12-18")
	if _, err := db.Reject(ctx, []string{day.ID}); err != nil {
		t.Fatal(err)
	}
	if moved, err := db.Daily(ctx, "2026-12-18"); err != nil || moved.ID == day.ID {
		t.Fatalf("the rejected daily %s stayed: %s %v", day.ID, moved.ID, err)
	}
	if n, err := db.Reject(ctx, nil); err != nil || n != 0 {
		t.Fatalf("unreject: %d %v", n, err)
	}
	var p struct {
		ID string `json:"id"`
	}
	if code := call(t, u, "GET", "/v1/puzzles/next?min=1200&max=1400", "", &p); code != 200 || p.ID != "smp04" {
		t.Fatalf("back on offer: %d %+v", code, p)
	}
}

func TestNotReadyWithoutTheBroker(t *testing.T) {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	down := httptest.NewServer(app.New(app.Options{Service: "puzzles", Store: db, Broker: downBroker{}, Verifier: verify, Log: log}))
	defer down.Close()
	res, err := http.Get(down.URL + "/health/ready")
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("ready with the broker down: %d", res.StatusCode)
	}
}

// A deleted account (user.deleted): its rating, attempts and runs go; another player's stay.
func TestADeletedUserStartsOver(t *testing.T) {
	ctx := context.Background()
	gone, kept := uuid.Must(uuid.NewV7()), uuid.Must(uuid.NewV7())
	for _, u := range []uuid.UUID{gone, kept} {
		attempt(t, u, "smp02", `{"moves":["e1e8"]}`)
		body := fmt.Sprintf(`{"id":"%s","mode":"storm","score":5,"mistakes":1,"best_combo":2,"duration_ms":180000}`, uuid.Must(uuid.NewV7()))
		if code := call(t, u, "POST", "/v1/puzzles/runs", body, nil); code != 200 {
			t.Fatalf("file run: %d", code)
		}
	}
	for range 2 { // at-least-once: the second finds nothing
		if err := db.DeleteUser(ctx, gone); err != nil {
			t.Fatal(err)
		}
	}
	if r, err := db.Rating(ctx, gone); err != nil || r.Rating != 1500 {
		t.Fatalf("rating after delete: %+v %v", r, err)
	}
	// Their token, still valid for minutes, writes nothing more.
	if code := call(t, gone, "POST", "/v1/puzzles/smp02/attempts", `{"moves":["e1e8"]}`, nil); code != 401 {
		t.Fatalf("a deleted account's token: %d", code)
	}
	if r, _ := db.Rating(ctx, kept); r.Rating <= 1500 {
		t.Fatalf("another player's rating went too: %+v", r)
	}
}

func TestModes(t *testing.T) {
	u := uuid.Must(uuid.NewV7())

	// A level: only its band, whatever the player's rating.
	var p struct {
		ID     string `json:"id"`
		Rating int    `json:"rating"`
	}
	if code := call(t, u, "GET", "/v1/puzzles/next?min=1200&max=1400", "", &p); code != 200 || p.ID != "smp04" {
		t.Fatalf("level 1200-1399: %d %+v", code, p)
	}
	if code := call(t, u, "GET", "/v1/puzzles/next?min=2000&max=2200", "", nil); code != 404 {
		t.Fatalf("empty level: %d", code)
	}

	// A run: the whole sample, easiest first, tried before or not.
	var ladder []struct {
		ID     string `json:"id"`
		Rating int    `json:"rating"`
	}
	if code := call(t, u, "GET", "/v1/puzzles/run?count=10", "", &ladder); code != 200 || len(ladder) != 5 {
		t.Fatalf("run: %d %+v", code, ladder)
	}
	for i := 1; i < len(ladder); i++ {
		if ladder[i].Rating < ladder[i-1].Rating {
			t.Fatalf("not rising: %+v", ladder)
		}
	}

	// Runs: the best is kept, and said when beaten.
	type record struct {
		Mode string `json:"mode"`
		Best struct {
			Score int `json:"score"`
			Runs  int `json:"runs"`
		} `json:"best"`
		NewBest bool `json:"new_best"`
	}
	file := func(score int) record {
		var r record
		body := fmt.Sprintf(`{"id":"%s","mode":"storm","score":%d,"mistakes":2,"best_combo":3,"duration_ms":180000}`, uuid.Must(uuid.NewV7()), score)
		if code := call(t, u, "POST", "/v1/puzzles/runs", body, &r); code != 200 {
			t.Fatalf("file run: %d", code)
		}
		return r
	}
	if r := file(12); !r.NewBest || r.Best.Score != 12 || r.Best.Runs != 1 {
		t.Fatalf("first run: %+v", r)
	}
	if r := file(9); r.NewBest || r.Best.Score != 12 || r.Best.Runs != 2 {
		t.Fatalf("lower run: %+v", r)
	}
	if r := file(15); !r.NewBest || r.Best.Score != 15 || r.Best.Runs != 3 {
		t.Fatalf("better run: %+v", r)
	}

	// Filed twice (a retry): stored once, answered the same; the id is not anyone else's.
	again := `{"id":"0193f5c4-0000-7000-8000-0000000000aa","mode":"rush","score":7,"mistakes":3,"best_combo":4,"duration_ms":90000}`
	var first, second record
	call(t, u, "POST", "/v1/puzzles/runs", again, &first)
	call(t, u, "POST", "/v1/puzzles/runs", again, &second)
	if !first.NewBest || first.Best.Runs != 1 || second != first {
		t.Fatalf("retried run: %+v then %+v", first, second)
	}
	if code := call(t, uuid.Must(uuid.NewV7()), "POST", "/v1/puzzles/runs", again, nil); code != 409 {
		t.Fatalf("someone else's run id: %d", code)
	}

	// min alone: near the player's rating, never below min.
	for range 3 {
		var q struct{ Rating int }
		if code := call(t, uuid.Must(uuid.NewV7()), "GET", "/v1/puzzles/next?min=1300", "", &q); code != 200 || q.Rating < 1300 {
			t.Fatalf("min alone: %d %+v", code, q)
		}
	}

	// Progress: first attempts by theme and band; runs leave attempts alone.
	attempt(t, u, "smp02", `{"moves":["e1e8"]}`)
	attempt(t, u, "smp04", `{"moves":["d5e6"]}`)
	var prog struct {
		Themes []struct {
			Theme         string `json:"theme"`
			Tried, Solved int
		} `json:"themes"`
		Bands []struct {
			From          int `json:"from"`
			Tried, Solved int
		} `json:"bands"`
		Storm *struct {
			Score int `json:"score"`
		} `json:"storm"`
		Rush *struct {
			Runs int `json:"runs"`
		} `json:"rush"`
	}
	if code := call(t, u, "GET", "/v1/puzzles/me/progress", "", &prog); code != 200 {
		t.Fatalf("progress: %d", code)
	}
	themes := map[string][2]int{}
	for _, th := range prog.Themes {
		themes[th.Theme] = [2]int{th.Tried, th.Solved}
	}
	if themes["endgame"] != [2]int{2, 1} || themes["fork"] != [2]int{1, 0} || themes["backRankMate"] != [2]int{1, 1} {
		t.Fatalf("themes: %+v", prog.Themes)
	}
	if len(prog.Bands) != 2 || prog.Bands[0].From != 1000 || prog.Bands[1].From != 1200 || prog.Bands[0].Solved != 1 {
		t.Fatalf("bands: %+v", prog.Bands)
	}
	if prog.Storm == nil || prog.Storm.Score != 15 || prog.Rush == nil {
		t.Fatalf("runs: %+v %+v", prog.Storm, prog.Rush)
	}

	// Themes of the set.
	var set []struct {
		Theme   string `json:"theme"`
		Puzzles int    `json:"puzzles"`
	}
	if code := call(t, u, "GET", "/v1/puzzles/themes", "", &set); code != 200 || set[0].Theme != "endgame" || set[0].Puzzles != 5 {
		t.Fatalf("themes: %d %+v", code, set)
	}
}
