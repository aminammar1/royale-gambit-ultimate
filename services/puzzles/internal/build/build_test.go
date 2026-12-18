package build_test

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/klauspost/compress/zstd"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/build"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/puzzle"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/testdata"
)

func buildFrom(t *testing.T, csv string) ([]byte, []byte) {
	t.Helper()
	picked, err := build.Select(strings.NewReader(csv), 60000)
	if err != nil {
		t.Fatal(err)
	}
	var seed, starter bytes.Buffer
	if err := build.WriteSeed(&seed, picked); err != nil {
		t.Fatal(err)
	}
	if err := build.WriteStarter(&starter, build.StarterPack(picked, 20, nil)); err != nil {
		t.Fatal(err)
	}
	return seed.Bytes(), starter.Bytes()
}

func TestSameInputSameOutput(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join(testdata.Contracts(t), "fixtures/puzzles/sample.csv"))
	if err != nil {
		t.Fatal(err)
	}
	// A broken line and a rarely played puzzle, which must both be left out.
	extra := "bad01,6k1/8/8/8/8/8/8/6K1 w - - 0 1,g1g2 g8g9,1200,75,95,2000,mate,,\n" +
		"rare1,6k1/5ppp/8/q7/8/8/P4PPP/3R2K1 b - - 0 1,a5a2 d1d8,950,75,95,10,mate,,\n"
	seedA, starterA := buildFrom(t, string(raw)+extra)
	seedB, starterB := buildFrom(t, string(raw)+extra)
	if !bytes.Equal(seedA, seedB) || !bytes.Equal(starterA, starterB) {
		t.Fatal("two runs on the same input wrote different files")
	}

	zr, err := zstd.NewReader(bytes.NewReader(seedA))
	if err != nil {
		t.Fatal(err)
	}
	defer zr.Close()
	var ids []string
	if err := puzzle.ReadCSV(zr, func(p puzzle.Puzzle) error { ids = append(ids, p.ID); return nil }); err != nil {
		t.Fatal(err)
	}
	if len(ids) != 5 {
		t.Fatalf("seed %v: want the 5 sample puzzles, without the broken and the rare one", ids)
	}
	// The services' tests load this seed (internal/testdata): it is the builder's, from the sample.
	if sampleSeed, _ := buildFrom(t, string(raw)); !bytes.Equal(sampleSeed, testdata.Sample) {
		t.Fatal("internal/testdata/sample.csv.zst is not what the builder makes of sample.csv: copy it again")
	}
	if !strings.Contains(string(starterA), `"number": `) {
		t.Fatalf("starter pack: %s", starterA)
	}
}
