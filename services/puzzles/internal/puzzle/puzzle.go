// Package puzzle is the chess of a puzzle (ADR-03: moves checked by corentings/chess, never by
// hand), its Glicko-1 rating, and the Lichess puzzle CSV.
package puzzle

import (
	"encoding/csv"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"math"
	"strconv"
	"strings"

	"github.com/corentings/chess/v2"
)

// Puzzle is one row of the Lichess puzzle database.
type Puzzle struct {
	ID         string
	Number     int // assigned by the database, in load order
	FEN        string
	Moves      []string // UCI; the opponent's first
	Rating     int
	Deviation  int
	Popularity int
	Plays      int
	Themes     []string
	GameURL    string
}

// ErrBadMoves: moves sent after the puzzle was already over.
var ErrBadMoves = errors.New("moves after the puzzle ended")

// Check replays the player's moves against the puzzle's line and says whether they solved it. A
// move that gives checkmate solves it at once, even if the line names another (Lichess does the
// same); any other move off the line, or an illegal one, fails it. Fewer moves than the line
// needs is not solved (the player stopped or saw the solution).
func Check(p Puzzle, played []string) (bool, error) {
	pos, err := position(p.FEN)
	if err != nil {
		return false, err
	}
	if pos, err = play(pos, p.Moves[0]); err != nil {
		return false, fmt.Errorf("puzzle %s: %w", p.ID, err)
	}
	for i, m := range played {
		want := 1 + 2*i
		if want >= len(p.Moves) {
			return false, ErrBadMoves
		}
		next, err := play(pos, m)
		if err != nil {
			return false, nil // an illegal move is a wrong one
		}
		if next.Status() == chess.Checkmate {
			if i != len(played)-1 {
				return false, ErrBadMoves
			}
			return true, nil
		}
		if !strings.EqualFold(m, p.Moves[want]) {
			return false, nil
		}
		if want+1 == len(p.Moves) {
			if i != len(played)-1 {
				return false, ErrBadMoves
			}
			return true, nil
		}
		if pos, err = play(next, p.Moves[want+1]); err != nil {
			return false, fmt.Errorf("puzzle %s: %w", p.ID, err)
		}
	}
	return false, nil
}

func position(fen string) (*chess.Position, error) {
	opt, err := chess.FEN(fen)
	if err != nil {
		return nil, fmt.Errorf("fen %q: %w", fen, err)
	}
	return chess.NewGame(opt).Position(), nil
}

// play makes a UCI move if it is legal in pos.
func play(pos *chess.Position, uci string) (*chess.Position, error) {
	m, err := chess.UCINotation{}.Decode(pos, strings.ToLower(uci))
	if err != nil {
		return nil, err
	}
	for _, v := range pos.ValidMoves() {
		if v.S1() == m.S1() && v.S2() == m.S2() && v.Promo() == m.Promo() {
			return pos.Update(&v), nil
		}
	}
	return nil, fmt.Errorf("illegal move %s", uci)
}

// Valid says whether a puzzle's line is legal from its FEN and ends on the player's move (an even
// number of moves): the importer drops any that is not.
func Valid(p Puzzle) bool {
	pos, err := position(p.FEN)
	if err != nil || len(p.Moves) < 2 || len(p.Moves)%2 != 0 {
		return false
	}
	for _, m := range p.Moves {
		if pos, err = play(pos, m); err != nil {
			return false
		}
	}
	return true
}

// Rating is a player's Glicko-1 rating.
type Rating struct{ Rating, Deviation float64 }

// Result is one game of a rating period: an opponent and the score against them (1 or 0).
type Result struct {
	Rating, Deviation, Score float64
}

// Start is a new player's rating; Floor and Ceiling bound the deviation; a player is provisional
// while their deviation is above ProvisionalAbove (contracts/fixtures/puzzles/rating.json).
// A first puzzle at the player's level moves them about 26 points, a settled player about 7.
var Start = Rating{1500, 100}

const (
	Floor            = 50
	Ceiling          = 350
	ProvisionalAbove = 75
)

var q = math.Ln10 / 400

func g(rd float64) float64 { return 1 / math.Sqrt(1+3*q*q*rd*rd/(math.Pi*math.Pi)) }

func expected(r, rj, rdj float64) float64 { return 1 / (1 + math.Pow(10, -g(rdj)*(r-rj)/400)) }

// Rate is Glicko-1 (Glickman 1999) for one rating period.
// shortcut: no deviation growth for idle time; add it if long breaks should make a rating move faster.
func Rate(r Rating, results ...Result) Rating {
	var d2inv, sum float64
	for _, o := range results {
		e := expected(r.Rating, o.Rating, o.Deviation)
		d2inv += q * q * g(o.Deviation) * g(o.Deviation) * e * (1 - e)
		sum += g(o.Deviation) * (o.Score - e)
	}
	denom := 1/(r.Deviation*r.Deviation) + d2inv
	return Rating{
		Rating:    r.Rating + q/denom*sum,
		Deviation: math.Min(math.Max(math.Sqrt(1/denom), Floor), Ceiling),
	}
}

// DailyIndex picks the daily puzzle for a date (YYYY-MM-DD) among n candidates.
func DailyIndex(date string, n int) int {
	h := fnv.New64a()
	_, _ = h.Write([]byte(date))
	return int(h.Sum64() % uint64(n))
}

// Header is the Lichess CSV's first row.
var Header = []string{"PuzzleId", "FEN", "Moves", "Rating", "RatingDeviation", "Popularity", "NbPlays", "Themes", "GameUrl", "OpeningTags"}

// ReadCSV reads the Lichess puzzle CSV, calling each for every row in order.
func ReadCSV(r io.Reader, each func(Puzzle) error) error {
	cr := csv.NewReader(r)
	cr.FieldsPerRecord = -1
	cr.ReuseRecord = true
	head, err := cr.Read()
	if err != nil {
		return fmt.Errorf("puzzle csv: %w", err)
	}
	if len(head) < 9 || head[0] != "PuzzleId" {
		return fmt.Errorf("puzzle csv: unexpected header %v", head)
	}
	for line := 2; ; line++ {
		rec, err := cr.Read()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("puzzle csv line %d: %w", line, err)
		}
		if len(rec) < 9 {
			return fmt.Errorf("puzzle csv line %d: %d fields", line, len(rec))
		}
		p := Puzzle{ID: rec[0], FEN: rec[1], Moves: strings.Fields(rec[2]), Themes: strings.Fields(rec[7]), GameURL: rec[8]}
		ints := []*int{&p.Rating, &p.Deviation, &p.Popularity, &p.Plays}
		for i, dst := range ints {
			if *dst, err = strconv.Atoi(rec[3+i]); err != nil {
				return fmt.Errorf("puzzle csv line %d: %s: %w", line, Header[3+i], err)
			}
		}
		if err := each(p); err != nil {
			return err
		}
	}
}

// Record is p as a CSV row, in Header's order (OpeningTags left out).
func Record(p Puzzle) []string {
	return []string{p.ID, p.FEN, strings.Join(p.Moves, " "), strconv.Itoa(p.Rating), strconv.Itoa(p.Deviation),
		strconv.Itoa(p.Popularity), strconv.Itoa(p.Plays), strings.Join(p.Themes, " "), p.GameURL, ""}
}
