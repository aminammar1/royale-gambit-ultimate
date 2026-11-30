package store

import (
	"context"
	"time"

	"github.com/google/uuid"
)

// Backdate makes an import look as if it last moved `ago`, for the tests of stale imports.
func (s *Store) Backdate(ctx context.Context, id uuid.UUID, ago time.Duration) error {
	_, err := s.pool.Exec(ctx, `UPDATE import_jobs SET updated_at = now() - $2::interval WHERE id = $1`,
		id, ago.String())
	return err
}

// Seed adds n synthetic games for owner straight in SQL, for the search speed test: players
// cycle through 50 names, results and openings through a few each.
func (s *Store) Seed(ctx context.Context, owner uuid.UUID, n int) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO games (id, owner_id, game_hash, source, white, black, white_elo, black_elo, result,
			played_at, event, time_control, eco, opening, ply_count, first_moves, pgn)
		SELECT gen_random_uuid(), $1, 'seed:' || i, 'lichess', 'player' || (i % 50), 'rival' || (i % 37),
			1500 + i % 400, 1500 + i % 300, (ARRAY['1-0', '0-1', '1/2-1/2'])[1 + i % 3],
			now() - (i || ' minutes')::interval, 'Rated blitz game', (ARRAY['60+0', '180+2', '600+5', '5400+30'])[1 + i % 4],
			(ARRAY['C65', 'B90', 'D37', 'B12', 'C18', 'A28'])[1 + i % 6],
			(ARRAY['Ruy Lopez: Berlin Defense', 'Sicilian Defense: Najdorf Variation', 'Queen''s Gambit Declined',
				'Caro-Kann Defense: Advance Variation', 'French Defense: Winawer Variation', 'English Opening: Four Knights'])[1 + i % 6],
			40 + i % 60, '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6', '[White "x"]'
		FROM generate_series(1, $2) AS i`, owner, n)
	return err
}

// Unindex forgets that owner's games were indexed, as games saved before the index existed.
func (s *Store) Unindex(ctx context.Context, owner uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM position_moves WHERE owner_id = $1`, owner); err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `DELETE FROM game_positions WHERE owner_id = $1`, owner); err != nil {
		return err
	}
	_, err := s.pool.Exec(ctx, `UPDATE games SET indexed = false WHERE owner_id = $1`, owner)
	return err
}

// SpeedOf is the speed the database reads from a time control.
func (s *Store) SpeedOf(ctx context.Context, tc *string, source string) (*string, error) {
	var speed *string
	err := s.pool.QueryRow(ctx, `SELECT game_speed($1, $2)`, tc, source).Scan(&speed)
	return speed, err
}

// Undate forgets owner's games' days, as games saved before dashed days were read.
func (s *Store) Undate(ctx context.Context, owner uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `UPDATE games SET played_at = NULL WHERE owner_id = $1`, owner)
	return err
}

// RunMigrationSQL runs one migration file again, as a data fix is tested.
func (s *Store) RunMigrationSQL(ctx context.Context, name string) error {
	text, err := migrations.ReadFile("migrations/" + name)
	if err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, string(text))
	return err
}
