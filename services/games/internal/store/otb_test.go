package store_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
)

func otbGame(id, month, white, wfide, black, bfide, variant string, day time.Time) sites.OTBGame {
	return sites.OTBGame{ID: id, Month: month, White: white, Black: black, WhiteFide: wfide, BlackFide: bfide,
		Played: day, Variant: variant, PGN: "pgn " + id}
}

func TestOTBIndexByFideIDOrNameNewestFirst(t *testing.T) {
	ctx := context.Background()
	if until, err := db.OTBUntil(ctx); err != nil || !until.IsZero() {
		t.Fatalf("empty index ends at %v, %v", until, err)
	}
	d := func(y, m, day int) time.Time { return time.Date(y, time.Month(m), day, 0, 0, 0, 0, time.UTC) }
	if err := db.LoadOTBMonth(ctx, "2021-03", []sites.OTBGame{
		otbGame("old00001", "2021-03", "Carlsen, Magnus", "1503014", "A", "1", "standard", d(2021, 3, 2)),
		otbGame("name0001", "2021-03", "B", "2", "Magnus Carlsen", "", "standard", d(2021, 3, 3)),
		// Another player of the same name, with an id of their own: not his.
		otbGame("other001", "2021-03", "Carlsen, Magnus", "999", "C", "3", "standard", d(2021, 3, 4)),
		otbGame("chess960", "2021-03", "Carlsen, Magnus", "1503014", "D", "4", "chess960", d(2021, 3, 5)),
		// Another variant (none is kept today, but the index must not hand one over).
		otbGame("crazyhs1", "2021-03", "Carlsen, Magnus", "1503014", "E", "5", "crazyhouse", d(2021, 3, 6)),
		otbGame("old00001", "2021-03", "Carlsen, Magnus", "1503014", "A", "1", "standard", d(2021, 3, 2)),
	}); err != nil {
		t.Fatal(err)
	}
	if err := db.LoadOTBMonth(ctx, "2024-07", []sites.OTBGame{
		otbGame("new00001", "2024-07", "E", "5", "Carlsen, Magnus", "1503014", "standard", d(2024, 7, 1)),
	}); err != nil {
		t.Fatal(err)
	}
	ids := func(from, to int) string {
		var got []string
		if err := db.OTBGames(ctx, "1503014", sites.NameKey("Carlsen, Magnus"), from, to, func(id, pgn string) error {
			if pgn != "pgn "+id {
				t.Errorf("%s: pgn %q", id, pgn)
			}
			got = append(got, id)
			return nil
		}); err != nil {
			t.Fatal(err)
		}
		return strings.Join(got, " ")
	}
	if got := ids(0, 0); got != "new00001 chess960 name0001 old00001" {
		t.Errorf("all years: %s", got)
	}
	if got := ids(2022, 0); got != "new00001" {
		t.Errorf("since 2022: %s", got)
	}
	if got := ids(0, 2021); got != "chess960 name0001 old00001" {
		t.Errorf("up to 2021: %s", got)
	}
	if until, err := db.OTBUntil(ctx); err != nil || !until.Equal(d(2024, 8, 1)) {
		t.Errorf("until %v, %v", until, err)
	}

	// Loading a month again replaces it.
	if err := db.LoadOTBMonth(ctx, "2024-07", nil); err != nil {
		t.Fatal(err)
	}
	months, err := db.OTBMonths(ctx)
	if err != nil || !months["2021-03"] || !months["2024-07"] || len(months) != 2 {
		t.Fatalf("months %v %v", months, err)
	}
	if got := ids(2022, 0); got != "" {
		t.Errorf("after reloading an empty month: %s", got)
	}
}
