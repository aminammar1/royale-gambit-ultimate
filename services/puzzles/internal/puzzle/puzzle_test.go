package puzzle_test

import (
	"encoding/json"
	"errors"
	"math"
	"os"
	"path/filepath"
	"testing"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/puzzle"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/testdata"
)

// sample is contracts/fixtures/puzzles/sample.csv, verified with python-chess.
func sample(t *testing.T) map[string]puzzle.Puzzle {
	t.Helper()
	f, err := os.Open(filepath.Join(testdata.Contracts(t), "fixtures/puzzles/sample.csv"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	out := map[string]puzzle.Puzzle{}
	if err := puzzle.ReadCSV(f, func(p puzzle.Puzzle) error { out[p.ID] = p; return nil }); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestCheck(t *testing.T) {
	ps := sample(t)
	cases := []struct {
		name, id string
		played   []string
		solved   bool
		err      error
	}{
		{"the line's mate", "smp01", []string{"d1d8"}, true, nil},
		{"a wrong move", "smp01", []string{"d1d7"}, false, nil},
		{"an illegal move is wrong", "smp01", []string{"d1h5"}, false, nil},
		{"no move yet", "smp01", nil, false, nil},
		{"an alternative mate", "smp02", []string{"e1e8"}, true, nil},
		{"the line's promotion", "smp03", []string{"e7e8q"}, true, nil},
		{"an underpromotion that also mates", "smp03", []string{"e7e8r"}, true, nil},
		{"a knight promotion does not mate", "smp03", []string{"e7e8n"}, false, nil},
		{"a promotion without its piece is illegal", "smp03", []string{"e7e8"}, false, nil},
		{"upper case UCI", "smp03", []string{"E7E8Q"}, true, nil},
		{"a fork, then the queen", "smp04", []string{"d5e7", "e7c6"}, true, nil},
		{"the fork alone is not the end", "smp04", []string{"d5e7"}, false, nil},
		{"the fork, then a wrong capture", "smp04", []string{"d5e7", "e7g6"}, false, nil},
		{"mate in two", "smp05", []string{"d2d8", "d1d8"}, true, nil},
		{"mate in two, wrong rook first", "smp05", []string{"d1d8"}, false, nil},
		{"moves after the end", "smp01", []string{"d1d8", "g1f1"}, false, puzzle.ErrBadMoves},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			solved, err := puzzle.Check(ps[c.id], c.played)
			if !errors.Is(err, c.err) || solved != c.solved {
				t.Fatalf("Check(%s, %v) = %v, %v; want %v, %v", c.id, c.played, solved, err, c.solved, c.err)
			}
		})
	}
}

func TestValid(t *testing.T) {
	for id, p := range sample(t) {
		if !puzzle.Valid(p) {
			t.Errorf("%s: its line is legal", id)
		}
	}
	bad := sample(t)["smp01"]
	bad.Moves = []string{"a5a2", "d1d9"}
	if puzzle.Valid(bad) {
		t.Error("a line with an impossible move is not valid")
	}
	bad.Moves = []string{"a5a2", "d1d7", "g8f8"}
	if puzzle.Valid(bad) {
		t.Error("a line ending on the opponent's move is not valid")
	}
}

func TestRateMatchesFixtures(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join(testdata.Contracts(t), "fixtures/puzzles/rating.json"))
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		ProvisionalAbove float64 `json:"provisional_above"`
		Start            puzzle.Rating
		Cases            []struct {
			Name    string
			Player  struct{ Rating, Deviation float64 }
			Results []puzzle.Result
			Want    struct{ Rating, Deviation float64 }
		}
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	if doc.Start != puzzle.Start || doc.ProvisionalAbove != puzzle.ProvisionalAbove {
		t.Fatalf("the fixture's start %v / provisional %v differ from the code's", doc.Start, doc.ProvisionalAbove)
	}
	for _, c := range doc.Cases {
		got := puzzle.Rate(puzzle.Rating{Rating: c.Player.Rating, Deviation: c.Player.Deviation}, c.Results...)
		if math.Abs(got.Rating-c.Want.Rating) > 0.01 || math.Abs(got.Deviation-c.Want.Deviation) > 0.01 {
			t.Errorf("%s: got %.2f/%.2f, want %.2f/%.2f", c.Name, got.Rating, got.Deviation, c.Want.Rating, c.Want.Deviation)
		}
	}
}

func TestDailyIndexIsStable(t *testing.T) {
	// Computed in Python; the app's offline pick (src/chess/puzzle.ts dailyIndex) checks the same numbers.
	if a, b := puzzle.DailyIndex("2026-12-04", 1000), puzzle.DailyIndex("2026-01-01", 1000); a != 520 || b != 899 {
		t.Fatalf("%d, %d; want 520, 899", a, b)
	}
	seen := map[int]bool{}
	for d := 1; d <= 28; d++ {
		seen[puzzle.DailyIndex("2026-02-"+string(rune('0'+d/10))+string(rune('0'+d%10)), 1000)] = true
	}
	if len(seen) < 20 {
		t.Fatalf("28 days picked only %d puzzles", len(seen))
	}
}
