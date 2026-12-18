package store_test

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

// A deleted account (user.deleted): everything the user kept here goes, nobody else's does, and
// an import of theirs still running saves nothing more.
func TestADeletedUserLeavesNothing(t *testing.T) {
	ctx := context.Background()
	gone, kept := uuid.Must(uuid.NewV7()), uuid.Must(uuid.NewV7())
	game := pgnOf("Gone", "Kept", "1-0", "2026.12.01", "1. e4 e5 2. Nf3 Nc6")
	for _, owner := range []uuid.UUID{gone, kept} {
		if _, err := db.SaveGames(ctx, owner, "pgn", nil, games(t, game)); err != nil {
			t.Fatal(err)
		}
		col, err := db.CreateCollection(ctx, owner, "Prep")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.SaveInto(ctx, owner, col.ID, games(t, game)); err != nil {
			t.Fatal(err)
		}
		if err := db.RecordView(ctx, owner, store.Viewed{DB: "masters", ID: "deleted-user", White: "a", Black: "b", Result: "*"}); err != nil {
			t.Fatal(err)
		}
	}
	job, _, err := db.CreateImport(ctx, gone, "lichess", "SomeoneGone", "", 100)
	if err != nil {
		t.Fatal(err)
	}

	// An event already sent names the user; it goes with them.
	if _, err := pool.Exec(ctx, `UPDATE outbox SET published_at = now()`); err != nil {
		t.Fatal(err)
	}
	n, err := db.DeleteUser(ctx, gone)
	if err != nil || n != 2 {
		t.Fatalf("deleted %d games, %v; want 2", n, err)
	}
	if n, err := db.DeleteUser(ctx, gone); err != nil || n != 0 {
		t.Fatalf("again: %d, %v", n, err)
	}
	if g, err := db.Deleted(ctx, gone); err != nil || !g {
		t.Fatalf("no tombstone: %v %v", g, err)
	}
	if g, err := db.Deleted(ctx, kept); err != nil || g {
		t.Fatalf("a tombstone for another user: %v %v", g, err)
	}
	// The import was running: its next batch finds no job and saves nothing.
	res, err := db.SaveGames(ctx, gone, "lichess", &job.ID, games(t, pgnOf("Late", "Batch", "0-1", "2026.12.02", "1. d4 d5")))
	if err != nil || len(res.Saved) != 0 {
		t.Fatalf("a late batch: %+v %v", res, err)
	}
	count := func(q string, owner uuid.UUID) int {
		var c int
		if err := pool.QueryRow(ctx, q, owner).Scan(&c); err != nil {
			t.Fatal(err)
		}
		return c
	}
	for _, q := range []string{
		`SELECT count(*) FROM games WHERE owner_id = $1`,
		`SELECT count(*) FROM game_positions WHERE owner_id = $1`,
		`SELECT count(*) FROM position_moves WHERE owner_id = $1`,
		`SELECT count(*) FROM import_jobs WHERE owner_id = $1`,
		`SELECT count(*) FROM collections WHERE owner_id = $1`,
		`SELECT count(*) FROM game_views WHERE viewer = $1`,
		`SELECT count(*) FROM outbox WHERE envelope->'data'->>'user_id' = $1::text`,
	} {
		if c := count(q, gone); c != 0 {
			t.Errorf("%s: %d left", q, c)
		}
		if c := count(q, kept); c == 0 && q != `SELECT count(*) FROM import_jobs WHERE owner_id = $1` {
			t.Errorf("%s: another user's rows went too", q)
		}
	}
}
