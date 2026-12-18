// Package seed is the puzzle set built into the service: puzzles.csv.zst, written by
// cmd/build-puzzles from the Lichess puzzle database (CC0). Every machine gets the same puzzles,
// numbers and daily puzzles.
package seed

import (
	"bytes"
	_ "embed"
	"strings"

	"github.com/klauspost/compress/zstd"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/puzzle"
)

//go:embed puzzles.csv.zst
var Raw []byte

// rejected.txt lists, one id a line, the seed's puzzles the bundled Stockfish rejects
// (apps/desktop/scripts/puzzle-check.mjs --write): they stay in the set but are not given out.
//
//go:embed rejected.txt
var rejected string

// Rejected is the ids in rejected.txt.
func Rejected() []string { return strings.Fields(rejected) }

// Puzzles reads the seed, in its order.
func Puzzles() ([]puzzle.Puzzle, error) { return Read(Raw) }

// Read reads a seed file (zstd CSV, as cmd/build-puzzles writes it), in its order.
func Read(raw []byte) ([]puzzle.Puzzle, error) {
	zr, err := zstd.NewReader(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	defer zr.Close()
	var out []puzzle.Puzzle
	err = puzzle.ReadCSV(zr, func(p puzzle.Puzzle) error { out = append(out, p); return nil })
	return out, err
}
