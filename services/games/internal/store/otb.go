package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
)

// OTBMonths lists the months of the broadcast database already loaded.
func (s *Store) OTBMonths(ctx context.Context) (map[string]bool, error) {
	rows, err := s.pool.Query(ctx, `SELECT month FROM otb_months`)
	if err != nil {
		return nil, err
	}
	months, err := pgx.CollectRows(rows, pgx.RowTo[string])
	out := map[string]bool{}
	for _, m := range months {
		out[m] = true
	}
	return out, err
}

// LoadOTBMonth replaces one month of the broadcast database, all or nothing. Another replica
// loading the same month at the same time makes this one a no-op.
func (s *Store) LoadOTBMonth(ctx context.Context, month string, games []sites.OTBGame) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var mine bool
		if err := tx.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock(hashtext('otb:' || $1))`, month).Scan(&mine); err != nil || !mine {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM otb_games WHERE month = $1`, month); err != nil {
			return err
		}
		// A game listed twice in a file is kept once.
		seen := map[string]bool{}
		rows := make([][]any, 0, len(games))
		for _, g := range games {
			if seen[g.ID] {
				continue
			}
			seen[g.ID] = true
			rows = append(rows, []any{g.ID, month, g.White, g.Black, sites.NameKey(g.White), sites.NameKey(g.Black),
				nullable(g.WhiteFide), nullable(g.BlackFide), g.Played, g.Variant, g.PGN})
		}
		if _, err := tx.CopyFrom(ctx, pgx.Identifier{"otb_games"}, []string{"id", "month", "white", "black",
			"white_key", "black_key", "white_fide", "black_fide", "played", "variant", "pgn"}, pgx.CopyFromRows(rows)); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO otb_months (month, games) VALUES ($1, $2)
			ON CONFLICT (month) DO UPDATE SET games = EXCLUDED.games, loaded_at = now()`, month, len(rows))
		return err
	})
}

// OTBUntil is the first day after the last month loaded; zero when none is.
func (s *Store) OTBUntil(ctx context.Context) (time.Time, error) {
	var last *string
	if err := s.pool.QueryRow(ctx, `SELECT max(month) FROM otb_months`).Scan(&last); err != nil || last == nil {
		return time.Time{}, err
	}
	m, err := time.Parse("2006-01", *last)
	if err != nil {
		return time.Time{}, errors.New("otb_months holds a month that is not YYYY-MM")
	}
	return m.AddDate(0, 1, 0), nil
}

// OTBGames implements sites.OTBIndex.
func (s *Store) OTBGames(ctx context.Context, fideID, nameKey string, from, to int, emit func(id, pgn string) error) error {
	rows, err := s.pool.Query(ctx, `SELECT id, pgn FROM otb_games
		WHERE variant IN ('standard', 'chess960')
		AND (white_fide = $1 OR black_fide = $1
			OR ($2 <> '' AND ((white_fide IS NULL AND white_key = $2) OR (black_fide IS NULL AND black_key = $2))))
		AND ($3 = 0 OR played >= make_date($3, 1, 1))
		AND ($4 = 0 OR played < make_date($4 + 1, 1, 1))
		ORDER BY played DESC, id`, fideID, nameKey, from, to)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id, text string
		if err := rows.Scan(&id, &text); err != nil {
			return err
		}
		if err := emit(id, text); err != nil {
			return err
		}
	}
	return rows.Err()
}
