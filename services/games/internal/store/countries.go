package store

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// CountryStats is a player's record against one country's players (contract: CountryStats).
type CountryStats struct {
	Country string `json:"country"`
	Games   int    `json:"games"`
	Wins    int    `json:"wins"`
	Draws   int    `json:"draws"`
	Losses  int    `json:"losses"`
}

// CountrySites are where a player's country is looked up: their username on a site, or their FIDE id.
var CountrySites = []string{"lichess", "chesscom", "fide"}

// countryOf joins a side's country: by its FIDE id when it has one, else by its username on the
// site the game came from. side has columns name, source and fide.
const countryOf = `LEFT JOIN player_countries f ON f.site = 'fide' AND f.key = side.fide
	LEFT JOIN player_countries u ON side.fide IS NULL AND u.site = side.source AND u.key = lower(side.name)`

// MissingCountries answers up to limit keys of site (a CountrySites value) whose country was never
// looked up, across every archive: lower-case usernames of sides with no FIDE id, or FIDE ids.
// A key whose look-up failed comes back once its retry time has passed.
func (s *Store) MissingCountries(ctx context.Context, site string, limit int) ([]string, error) {
	var sql string
	switch site {
	case "fide":
		sql = `SELECT DISTINCT key FROM (
			SELECT white_fide_id AS key FROM games WHERE collection_id IS NULL AND white_fide_id IS NOT NULL
			UNION SELECT black_fide_id FROM games WHERE collection_id IS NULL AND black_fide_id IS NOT NULL) side
			WHERE NOT EXISTS (SELECT 1 FROM player_countries p WHERE p.site = $1 AND p.key = side.key
				AND (p.retry_at IS NULL OR p.retry_at > now())) LIMIT $2`
	case "lichess", "chesscom":
		sql = `SELECT DISTINCT key FROM (
			SELECT lower(white) AS key FROM games WHERE collection_id IS NULL AND source = $1 AND white_fide_id IS NULL
			UNION SELECT lower(black) FROM games WHERE collection_id IS NULL AND source = $1 AND black_fide_id IS NULL) side
			WHERE key NOT IN ('', '?') AND NOT EXISTS (SELECT 1 FROM player_countries p WHERE p.site = $1 AND p.key = side.key
				AND (p.retry_at IS NULL OR p.retry_at > now()))
			LIMIT $2`
	default:
		return nil, fmt.Errorf("no countries on %q", site)
	}
	rows, err := s.pool.Query(ctx, sql, site, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// SetCountries records what was found for keys of site: a country, or nil when the player shows none.
func (s *Store) SetCountries(ctx context.Context, site string, found map[string]*string) error {
	batch := &pgx.Batch{}
	for key, country := range found {
		batch.Queue(`INSERT INTO player_countries (site, key, country) VALUES ($1, $2, $3)
			ON CONFLICT (site, key) DO UPDATE SET country = excluded.country, retry_at = NULL, checked_at = now()`, site, key, country)
	}
	return s.pool.SendBatch(ctx, batch).Close()
}

// countryStandings scores player against each country of their opponents in owner's games, most
// wins first, and counts the games whose opponent's country is not known.
func (s *Store) countryStandings(ctx context.Context, owner uuid.UUID, player string) ([]CountryStats, int, error) {
	rows, err := s.pool.Query(ctx, `SELECT coalesce(f.country, u.country), count(*),
			count(*) FILTER (WHERE side.won), count(*) FILTER (WHERE side.result = '1/2-1/2'), count(*) FILTER (WHERE side.lost)
		FROM (
			SELECT CASE WHEN me THEN black ELSE white END AS name, CASE WHEN me THEN black_fide_id ELSE white_fide_id END AS fide,
				source, result, (me AND result = '1-0') OR (NOT me AND result = '0-1') AS won,
				(me AND result = '0-1') OR (NOT me AND result = '1-0') AS lost
			FROM (SELECT *, lower(white) = lower($2) AS me FROM games
				WHERE owner_id = $1 AND collection_id IS NULL AND (lower(white) = lower($2) OR lower(black) = lower($2))) g
		) side `+countryOf+`
		GROUP BY 1 ORDER BY 3 DESC, 2 DESC, 1`, owner, player)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	list := []CountryStats{}
	unknown := 0
	for rows.Next() {
		var country *string
		var c CountryStats
		if err := rows.Scan(&country, &c.Games, &c.Wins, &c.Draws, &c.Losses); err != nil {
			return nil, 0, err
		}
		if country == nil {
			unknown += c.Games
			continue
		}
		c.Country = *country
		list = append(list, c)
	}
	return list, unknown, rows.Err()
}

// RetryCountries puts off keys of site whose look-up failed until after; a country already
// found or a player who shows none is left as it is.
func (s *Store) RetryCountries(ctx context.Context, site string, keys []string, after time.Time) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO player_countries (site, key, retry_at) SELECT $1, k, $3 FROM unnest($2::text[]) k
		ON CONFLICT (site, key) DO UPDATE SET retry_at = excluded.retry_at, checked_at = now()
		WHERE player_countries.retry_at IS NOT NULL`, site, keys, after)
	return err
}
