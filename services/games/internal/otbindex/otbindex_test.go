package otbindex_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/otbindex"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
)

type source struct {
	months []string
	broken string
}

func (s source) Months(context.Context) ([]string, error) { return s.months, nil }

func (s source) Read(_ context.Context, month string, emit func(sites.OTBGame) error) error {
	if month == s.broken {
		return errors.New("cut off")
	}
	return emit(sites.OTBGame{ID: "g" + month, Month: month})
}

type idx struct {
	have   map[string]bool
	loaded []string
}

func (x *idx) OTBMonths(context.Context) (map[string]bool, error) { return x.have, nil }

func (x *idx) LoadOTBMonth(_ context.Context, month string, games []sites.OTBGame) error {
	if len(games) != 1 || games[0].Month != month {
		return errors.New("wrong games")
	}
	x.loaded = append(x.loaded, month)
	return nil
}

func TestLoadsMissingMonthsOldestFirstAndStopsAtAFailure(t *testing.T) {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	x := &idx{have: map[string]bool{"2020-02": true}}
	src := source{months: []string{"2020-01", "2020-02", "2020-03", "2020-04", "2020-05"}, broken: "2020-04"}
	n, err := otbindex.Load(context.Background(), src, x, log)
	// 2020-05 waits for 2020-04: the index never has a gap.
	if err == nil || n != 2 || strings.Join(x.loaded, " ") != "2020-01 2020-03" {
		t.Fatalf("n %d err %v loaded %v", n, err, x.loaded)
	}
}
