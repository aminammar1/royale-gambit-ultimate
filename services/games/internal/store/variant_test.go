package store_test

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

const chess960 = `[Site "https://lichess.org/AbCd1234"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]
[Variant "Chess960"]
[FEN "bnrkqbrn/pppppppp/8/8/8/8/PPPPPPPP/BNRKQBRN w GCgc - 0 1"]

1. e4 e5 2. Nf3 Nf6 3. O-O O-O 1-0
`

func TestChess960GamesAreFiledNotInMyGames(t *testing.T) {
	ctx := context.Background()
	owner := uuid.Must(uuid.NewV7())
	res, err := db.SaveGames(ctx, owner, "lichess", nil, games(t, chess960))
	if err != nil || len(res.Saved) != 1 || res.Saved[0].Variant != "chess960" {
		t.Fatalf("%v %+v", err, res)
	}
	again, err := db.SaveGames(ctx, owner, "lichess", nil, games(t, chess960))
	if err != nil || again.Duplicates != 1 {
		t.Fatalf("again %v %+v", err, again)
	}
	page, _, err := db.Search(ctx, owner, store.Filter{Sort: "newest"})
	if err != nil || len(page) != 1 || page[0].Variant != "chess960" || page[0].PlyCount != 6 {
		t.Fatalf("search %v %+v", err, page)
	}
	var counted int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM position_moves WHERE owner_id = $1`, owner).Scan(&counted); err != nil || counted != 0 {
		t.Fatalf("960 positions in My games: %d %v", counted, err)
	}
	// Standard games say so.
	res, err = db.SaveGames(ctx, owner, "pgn", nil, games(t, "[White \"X\"]\n[Black \"Y\"]\n[Result \"*\"]\n\n1. e4 *\n"))
	if err != nil || res.Saved[0].Variant != "standard" {
		t.Fatalf("standard %v %+v", err, res)
	}
	// The Library's variant filter.
	for v, want := range map[string]string{"chess960": "Alice", "standard": "X"} {
		page, _, err = db.Search(ctx, owner, store.Filter{Variant: v})
		if err != nil || len(page) != 1 || page[0].White != want {
			t.Fatalf("variant %s: %v %+v", v, err, page)
		}
	}
}
