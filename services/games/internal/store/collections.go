package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/pgn"
)

// ErrNameTaken: the owner already has a database of that name (case ignored).
var ErrNameTaken = errors.New("name taken")

// Collection is one of an owner's databases (contract: Collection).
type Collection struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Games     int       `json:"games"`
	CreatedAt time.Time `json:"created_at"`
}

const collectionCols = `c.id, c.name, (SELECT count(*) FROM games g WHERE g.collection_id = c.id), c.created_at`

func scanCollection(row pgx.Row) (Collection, error) {
	var c Collection
	err := row.Scan(&c.ID, &c.Name, &c.Games, &c.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, ErrNotFound
	}
	return c, nameTaken(err)
}

func nameTaken(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return ErrNameTaken
	}
	return err
}

// Collections are owner's databases by name.
func (s *Store) Collections(ctx context.Context, owner uuid.UUID) ([]Collection, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+collectionCols+` FROM collections c WHERE owner_id = $1 ORDER BY lower(name)`, owner)
	if err != nil {
		return nil, err
	}
	list, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Collection, error) { return scanCollection(r) })
	if list == nil {
		list = []Collection{}
	}
	return list, err
}

// Collection is one of owner's databases; ErrNotFound when it is not theirs.
func (s *Store) Collection(ctx context.Context, owner, id uuid.UUID) (Collection, error) {
	return scanCollection(s.pool.QueryRow(ctx, `SELECT `+collectionCols+` FROM collections c WHERE owner_id = $1 AND id = $2`, owner, id))
}

// CreateCollection adds an empty database.
func (s *Store) CreateCollection(ctx context.Context, owner uuid.UUID, name string) (Collection, error) {
	return scanCollection(s.pool.QueryRow(ctx, `INSERT INTO collections AS c (id, owner_id, name) VALUES ($1, $2, $3)
		RETURNING `+collectionCols, uuid.Must(uuid.NewV7()), owner, strings.TrimSpace(name)))
}

// RenameCollection renames one of owner's databases.
func (s *Store) RenameCollection(ctx context.Context, owner, id uuid.UUID, name string) (Collection, error) {
	return scanCollection(s.pool.QueryRow(ctx, `UPDATE collections AS c SET name = $3 WHERE owner_id = $1 AND id = $2
		RETURNING `+collectionCols, owner, id, strings.TrimSpace(name)))
}

// DeleteCollection deletes one of owner's databases with its games (each batch with its
// games.deleted event, as any deletion); it answers how many games went. The database goes once
// none of its games is left, its row locked so no save can file one meanwhile.
func (s *Store) DeleteCollection(ctx context.Context, owner, id uuid.UUID) (int, error) {
	if _, err := s.Collection(ctx, owner, id); err != nil {
		return 0, err
	}
	total := 0
	for {
		n, err := s.deleteWhere(ctx, owner, `collection_id = $2`, id)
		total += n
		if err != nil {
			return total, err
		}
		left := false
		err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SELECT 1 FROM collections WHERE owner_id = $1 AND id = $2 FOR UPDATE`, owner, id); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM games WHERE collection_id = $1)`, id).Scan(&left); err != nil || left {
				return err
			}
			_, err := tx.Exec(ctx, `DELETE FROM collections WHERE owner_id = $1 AND id = $2`, owner, id)
			return err
		})
		if err != nil || !left {
			return total, err
		}
	}
}

// SaveInto files games in one of owner's databases (source pgn); ErrNotFound when it is not theirs.
func (s *Store) SaveInto(ctx context.Context, owner, collection uuid.UUID, games []*pgn.Game) (SaveResult, error) {
	return s.save(ctx, owner, "pgn", nil, &collection, games)
}

// Shelves counts the archive's drawers (contract: Shelves).
type Shelves struct {
	Archive   int            `json:"archive"`
	Mine      []MineCount    `json:"mine"`
	Players   []ShelfPlayer  `json:"players"`
	Countries []CountryCount `json:"countries"`
	Openings  []ShelfCount   `json:"openings"`
}

// ShelfPlayer is a player of the archive, their games and their country (nil when not known).
type ShelfPlayer struct {
	Name    string  `json:"name"`
	Games   int     `json:"games"`
	Country *string `json:"country"`
}

// CountryCount is how many of the archive's players come from one country.
type CountryCount struct {
	Country string `json:"country"`
	Players int    `json:"players"`
}

// MineCount is how many of the owner's own games one of their names has from one source.
type MineCount struct {
	Source string `json:"source"`
	Name   string `json:"name"`
	Games  int    `json:"games"`
}

// ShelfCount is a drawer's name and its games.
type ShelfCount struct {
	Name  string `json:"name"`
	Games int    `json:"games"`
}

// Shelves counts owner's archive: their own games (names, case ignored) by source and by opening
// family, and the players with the most games, their own names left out, with their countries;
// country, when given, keeps that country's players only.
func (s *Store) Shelves(ctx context.Context, owner uuid.UUID, names []string, country string) (Shelves, error) {
	sh := Shelves{Mine: []MineCount{}}
	lower := make([]string, len(names))
	for i, n := range names {
		lower[i] = strings.ToLower(n)
	}
	const archive = `FROM games WHERE owner_id = $1 AND collection_id IS NULL`
	const mine = ` AND (lower(white) = ANY($2) OR lower(black) = ANY($2))`
	if err := s.pool.QueryRow(ctx, `SELECT count(*) `+archive, owner).Scan(&sh.Archive); err != nil {
		return sh, err
	}
	counts := func(sql string, args ...any) ([]ShelfCount, error) {
		rows, err := s.pool.Query(ctx, sql, args...)
		if err != nil {
			return nil, err
		}
		list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ShelfCount])
		if list == nil {
			list = []ShelfCount{}
		}
		return list, err
	}
	if len(names) > 0 {
		const theirs = `CASE WHEN lower(white) = ANY($2) THEN white ELSE black END`
		rows, err := s.pool.Query(ctx, `SELECT source, (array_agg(`+theirs+` ORDER BY sort_at DESC))[1], count(*) `+
			archive+mine+` GROUP BY source, lower(`+theirs+`) ORDER BY count(*) DESC`, owner, lower)
		if err != nil {
			return sh, err
		}
		if sh.Mine, err = pgx.CollectRows(rows, pgx.RowToStructByPos[MineCount]); err != nil {
			return sh, err
		}
	}
	// Each player once: the name and country of their newest game that has one, for the case to show.
	const players = `WITH players AS (
		SELECT (array_agg(side.name ORDER BY at DESC))[1] AS name, count(*) AS games,
			(array_agg(coalesce(f.country, u.country) ORDER BY at DESC) FILTER (WHERE coalesce(f.country, u.country) IS NOT NULL))[1] AS country
		FROM (SELECT white AS name, sort_at AS at, source, white_fide_id AS fide ` + archive + `
			UNION ALL SELECT black, sort_at, source, black_fide_id ` + archive + `) side ` + countryOf + `
		WHERE NOT lower(side.name) = ANY($2) AND side.name NOT IN ('', '?')
		GROUP BY lower(side.name))`
	rows, err := s.pool.Query(ctx, players+` SELECT name, games, country FROM players
		WHERE $3 = '' OR country = $3 ORDER BY games DESC, lower(name) LIMIT CASE WHEN $3 = '' THEN 40 ELSE 200 END`,
		owner, lower, country)
	if err != nil {
		return sh, err
	}
	if sh.Players, err = pgx.CollectRows(rows, pgx.RowToStructByPos[ShelfPlayer]); err != nil {
		return sh, err
	}
	rows, err = s.pool.Query(ctx, players+` SELECT country, count(*) FROM players WHERE country IS NOT NULL
		GROUP BY country ORDER BY count(*) DESC, country`, owner, lower)
	if err != nil {
		return sh, err
	}
	if sh.Countries, err = pgx.CollectRows(rows, pgx.RowToStructByPos[CountryCount]); err != nil {
		return sh, err
	}
	if sh.Players == nil {
		sh.Players = []ShelfPlayer{}
	}
	if sh.Countries == nil {
		sh.Countries = []CountryCount{}
	}
	which := archive
	args := []any{owner}
	if len(names) > 0 {
		which, args = archive+mine, append(args, lower)
	}
	sh.Openings, err = counts(`SELECT split_part(opening, ':', 1), count(*) `+which+` AND opening IS NOT NULL
		GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 40`, args...)
	return sh, err
}
