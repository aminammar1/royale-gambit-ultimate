// Command build-puzzles picks the service's puzzle set from the Lichess puzzle database and
// writes the seed built into the service and the app's offline starter pack. Same input, same
// output, byte for byte.
//
//	build-puzzles -in data/raw/lichess_db_puzzle.csv.zst \
//	  -seed services/puzzles/seed/puzzles.csv.zst -starter apps/desktop/src/features/puzzles/starter.json
package main

import (
	"bufio"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/klauspost/compress/zstd"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/build"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/puzzle"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/seed"
)

func main() {
	in := flag.String("in", "data/raw/lichess_db_puzzle.csv.zst", "the Lichess puzzle CSV, plain or .zst")
	seedOut := flag.String("seed", "seed/puzzles.csv.zst", "where to write the seed")
	starterOut := flag.String("starter", "", "where to write the starter pack (JSON); empty writes none")
	total := flag.Int("total", 60000, "about how many puzzles to keep")
	perBand := flag.Int("starter-per-band", 20, "starter puzzles per 200-point band")
	flag.Parse()
	if err := run(*in, *seedOut, *starterOut, *total, *perBand); err != nil {
		fmt.Fprintln(os.Stderr, "build-puzzles:", err)
		os.Exit(1)
	}
}

func run(in, seedOut, starterOut string, total, perBand int) error {
	f, err := os.Open(in)
	if err != nil {
		return err
	}
	defer f.Close()
	var r io.Reader = bufio.NewReaderSize(f, 1<<20)
	if strings.HasSuffix(in, ".zst") {
		zr, err := zstd.NewReader(r)
		if err != nil {
			return err
		}
		defer zr.Close()
		r = zr
	}
	picked, err := build.Select(r, total)
	if err != nil {
		return err
	}
	if err := writeSeed(seedOut, picked); err != nil {
		return err
	}
	fmt.Printf("%d puzzles written to %s\n", len(picked), seedOut)
	if starterOut == "" {
		return nil
	}
	// The puzzles the engine check rejected never go in the pack (their numbers stay the seed's).
	skip := map[string]bool{}
	for _, id := range seed.Rejected() {
		skip[id] = true
	}
	pack := build.StarterPack(picked, perBand, skip)
	out, err := os.Create(starterOut)
	if err != nil {
		return err
	}
	if err := build.WriteStarter(out, pack); err != nil {
		_ = out.Close()
		return err
	}
	fmt.Printf("%d starter puzzles written to %s\n", len(pack), starterOut)
	return out.Close()
}

func writeSeed(path string, ps []puzzle.Puzzle) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	if err := build.WriteSeed(f, ps); err != nil {
		_ = f.Close()
		return err
	}
	return f.Close()
}
