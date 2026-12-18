// Package build picks the service's puzzle set from the Lichess puzzle database (ADR-07):
// well-tried puzzles, balanced by rating band and motif, chosen by a hash of their id so the same
// input always gives the same set in the same order.
package build

import (
	"container/heap"
	"encoding/csv"
	"encoding/json"
	"hash/fnv"
	"io"
	"slices"

	"github.com/klauspost/compress/zstd"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/puzzle"
)

// Motifs name a puzzle's cell, in this order of preference; the rest is "other".
var Motifs = []string{"mateIn1", "mateIn2", "mateIn3", "backRankMate", "smotheredMate", "fork", "pin", "skewer",
	"discoveredAttack", "doubleCheck", "deflection", "attraction", "clearance", "interference", "hangingPiece",
	"trappedPiece", "promotion", "sacrifice", "quietMove", "defensiveMove", "endgame"}

const (
	bandWidth = 200
	minRating = 400
	maxRating = 3000
)

// Wanted is whether a puzzle is good enough to keep: played often, liked, with a settled rating.
func Wanted(p puzzle.Puzzle) bool {
	return p.Plays >= 300 && p.Popularity >= 80 && p.Deviation <= 90 && p.Rating >= minRating && p.Rating < maxRating
}

func key(p puzzle.Puzzle) uint64 {
	h := fnv.New64a()
	_, _ = h.Write([]byte("royale-gambit:" + p.ID))
	return h.Sum64()
}

func motif(p puzzle.Puzzle) string {
	for _, m := range Motifs {
		if slices.Contains(p.Themes, m) {
			return m
		}
	}
	return "other"
}

type cell struct {
	band  int
	motif string
}

// keep holds a cell's `size` puzzles with the smallest keys (a max-heap on key).
type keep struct {
	size  int
	items []puzzle.Puzzle
}

func (k *keep) Len() int           { return len(k.items) }
func (k *keep) Less(i, j int) bool { return key(k.items[i]) > key(k.items[j]) }
func (k *keep) Swap(i, j int)      { k.items[i], k.items[j] = k.items[j], k.items[i] }
func (k *keep) Push(x any)         { k.items = append(k.items, x.(puzzle.Puzzle)) }
func (k *keep) Pop() any {
	last := k.items[len(k.items)-1]
	k.items = k.items[:len(k.items)-1]
	return last
}

func (k *keep) offer(p puzzle.Puzzle) {
	if k.Len() < k.size {
		heap.Push(k, p)
	} else if key(p) < key(k.items[0]) {
		k.items[0] = p
		heap.Fix(k, 0)
	}
}

// Select reads the Lichess CSV and keeps about `total` puzzles, an even share per rating band and
// motif (a thin cell gives what it has), ordered by key. Every kept line is legal (puzzle.Valid).
func Select(r io.Reader, total int) ([]puzzle.Puzzle, error) {
	bands := (maxRating - minRating) / bandWidth
	per := max(1, total/(bands*(len(Motifs)+1)))
	cells := map[cell]*keep{}
	err := puzzle.ReadCSV(r, func(p puzzle.Puzzle) error {
		if !Wanted(p) {
			return nil
		}
		c := cell{(p.Rating - minRating) / bandWidth, motif(p)}
		k := cells[c]
		if k == nil {
			k = &keep{size: per * 2} // twice the share, so invalid lines can be dropped below
			cells[c] = k
		}
		k.offer(p)
		return nil
	})
	if err != nil {
		return nil, err
	}
	var out []puzzle.Puzzle
	for _, k := range cells {
		slices.SortFunc(k.items, func(a, b puzzle.Puzzle) int { return cmpKey(a, b) })
		n := 0
		for _, p := range k.items {
			if n == per {
				break
			}
			if puzzle.Valid(p) {
				out = append(out, p)
				n++
			}
		}
	}
	slices.SortFunc(out, cmpKey)
	return out, nil
}

func cmpKey(a, b puzzle.Puzzle) int {
	ka, kb := key(a), key(b)
	switch {
	case ka < kb:
		return -1
	case ka > kb:
		return 1
	}
	return 0
}

// Starter is the app's offline pack: up to perBand puzzles of each band from 600 to 2400, the
// most popular first, with the number each has in the seed (its place, from 1).
type Starter struct {
	ID     string   `json:"id"`
	Number int      `json:"number"`
	FEN    string   `json:"fen"`
	Moves  []string `json:"moves"`
	Rating int      `json:"rating"`
	Themes []string `json:"themes"`
}

// StarterPack picks the offline pack from the seed, in seed order.
func StarterPack(seed []puzzle.Puzzle, perBand int, skip map[string]bool) []Starter {
	type ranked struct {
		p      puzzle.Puzzle
		number int
	}
	byBand := map[int][]ranked{}
	for i, p := range seed {
		if p.Rating >= 600 && p.Rating < 2400 && p.Popularity >= 90 && !skip[p.ID] {
			b := p.Rating / bandWidth
			byBand[b] = append(byBand[b], ranked{p, i + 1})
		}
	}
	var picked []ranked
	for _, rs := range byBand {
		slices.SortStableFunc(rs, func(a, b ranked) int { return b.p.Popularity - a.p.Popularity })
		picked = append(picked, rs[:min(perBand, len(rs))]...)
	}
	slices.SortFunc(picked, func(a, b ranked) int { return a.number - b.number })
	out := make([]Starter, len(picked))
	for i, r := range picked {
		out[i] = Starter{r.p.ID, r.number, r.p.FEN, r.p.Moves, r.p.Rating, r.p.Themes}
	}
	return out
}

// WriteStarter writes the pack as indented JSON.
func WriteStarter(w io.Writer, pack []Starter) error {
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(pack)
}

// WriteSeed writes the puzzles as the Lichess CSV, zstd-compressed (one encoder thread, so the
// bytes are the same every run).
func WriteSeed(w io.Writer, ps []puzzle.Puzzle) error {
	zw, err := zstd.NewWriter(w, zstd.WithEncoderConcurrency(1), zstd.WithEncoderLevel(zstd.SpeedBetterCompression))
	if err != nil {
		return err
	}
	cw := csv.NewWriter(zw)
	if err := cw.Write(puzzle.Header); err != nil {
		return err
	}
	for _, p := range ps {
		if err := cw.Write(puzzle.Record(p)); err != nil {
			return err
		}
	}
	cw.Flush()
	if err := cw.Error(); err != nil {
		return err
	}
	return zw.Close()
}
