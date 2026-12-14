package store_test

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

func TestDatabasesKeepTheirGamesApart(t *testing.T) {
	ctx := context.Background()
	owner, other := uuid.New(), uuid.New()
	najdorf := pgnOf("Fischer", "Spassky", "1-0", "1972.07.11", "1. e4 c5 2. Nf3 d6 1-0")
	mine := pgnOf("Amine", "Bob", "0-1", "2026.12.01", "1. d4 d5 0-1")

	col, err := db.CreateCollection(ctx, owner, " Najdorf prep ")
	if err != nil || col.Name != "Najdorf prep" || col.Games != 0 {
		t.Fatalf("create: %+v %v", col, err)
	}
	if _, err := db.CreateCollection(ctx, owner, "NAJDORF PREP"); !errors.Is(err, store.ErrNameTaken) {
		t.Fatalf("same name, case ignored: %v", err)
	}
	if _, err := db.CreateCollection(ctx, other, "Najdorf prep"); err != nil {
		t.Fatalf("another owner may use the name: %v", err)
	}
	// The same game in the archive and in the database: both are kept.
	if _, err := db.SaveGames(ctx, owner, "pgn", nil, games(t, najdorf, mine)); err != nil {
		t.Fatal(err)
	}
	res, err := db.SaveInto(ctx, owner, col.ID, games(t, najdorf))
	if err != nil || len(res.Saved) != 1 {
		t.Fatalf("into the database: %+v %v", res, err)
	}
	if res, _ = db.SaveInto(ctx, owner, col.ID, games(t, najdorf)); res.Duplicates != 1 {
		t.Fatalf("twice in one database is a duplicate: %+v", res)
	}
	if _, err := db.SaveInto(ctx, other, col.ID, games(t, mine)); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("another owner's database: %v", err)
	}

	archive, err := db.Count(ctx, owner, store.Filter{})
	if err != nil || archive != 2 {
		t.Fatalf("archive: %d %v", archive, err)
	}
	inCol, _ := db.Count(ctx, owner, store.Filter{Collection: &col.ID})
	if inCol != 1 {
		t.Fatalf("database: %d", inCol)
	}
	if st, _ := db.PlayerStats(ctx, owner, "Fischer"); st.Games != 1 {
		t.Fatalf("a player's record is the archive's: %d", st.Games)
	}

	list, err := db.Collections(ctx, owner)
	if err != nil || len(list) != 1 || list[0].Games != 1 {
		t.Fatalf("list: %+v %v", list, err)
	}
	if c, err := db.RenameCollection(ctx, owner, col.ID, "Sicilian"); err != nil || c.Name != "Sicilian" {
		t.Fatalf("rename: %+v %v", c, err)
	}

	sh, err := db.Shelves(ctx, owner, []string{"amine"}, "")
	if err != nil {
		t.Fatal(err)
	}
	if sh.Archive != 2 || len(sh.Mine) != 1 || sh.Mine[0] != (store.MineCount{Source: "pgn", Name: "Amine", Games: 1}) {
		t.Fatalf("shelves: %+v", sh)
	}
	for _, p := range sh.Players {
		if p.Name == "Amine" {
			t.Fatalf("the owner's own name is not among the players: %+v", sh.Players)
		}
	}
	if len(sh.Players) != 3 || sh.Players[0].Games != 1 {
		t.Fatalf("players: %+v", sh.Players)
	}

	n, err := db.DeleteCollection(ctx, owner, col.ID)
	if err != nil || n != 1 {
		t.Fatalf("delete: %d %v", n, err)
	}
	if _, err := db.Collection(ctx, owner, col.ID); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("gone: %v", err)
	}
	if archive, _ = db.Count(ctx, owner, store.Filter{}); archive != 2 {
		t.Fatalf("the archive keeps its games: %d", archive)
	}
}
