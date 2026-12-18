// Package store keeps the puzzles service's data in its own Postgres database (ADR-06): the
// puzzles, each player's rating and first attempts, and the outbox of events to publish.
package store

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5" // the pgx5:// driver
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"go.opentelemetry.io/otel/trace"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/puzzle"
)

//go:embed migrations/*.sql
var migrations embed.FS

// ErrNotFound: no such puzzle, or none left to give.
var ErrNotFound = errors.New("not found")

// Store is the service's database.
type Store struct{ pool *pgxpool.Pool }

// Migrate brings the schema up to date. url is postgres://...
func Migrate(url string) error {
	src, err := iofs.New(migrations, "migrations")
	if err != nil {
		return err
	}
	m, err := migrate.NewWithSourceInstance("iofs", src, "pgx5://"+strings.TrimPrefix(strings.TrimPrefix(url, "postgresql://"), "postgres://"))
	if err != nil {
		return fmt.Errorf("migrations: %w", err)
	}
	defer m.Close()
	if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		return fmt.Errorf("migrations: %w", err)
	}
	return nil
}

// Open connects to Postgres.
func Open(ctx context.Context, url string) (*Store, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, fmt.Errorf("DATABASE_URL: %w", err)
	}
	return &Store{pool: pool}, nil
}

// Close ends every connection.
func (s *Store) Close() { s.pool.Close() }

// Ping checks the database answers.
func (s *Store) Ping(ctx context.Context) error { return s.pool.Ping(ctx) }

// Load adds a seed's puzzles in order, once per seed: puzzles already there keep their number, new
// ones are numbered after the highest, in seed order, so a first seed's numbers are its places
// (1, 2, …) as in the app's starter pack.
// It answers how many were new (0 when this seed was loaded before).
func (s *Store) Load(ctx context.Context, seed []byte, puzzles []puzzle.Puzzle) (int, error) {
	sum := sha256.Sum256(seed)
	hash := hex.EncodeToString(sum[:])
	added := 0
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `INSERT INTO seeds (sha256, puzzles) VALUES ($1, $2) ON CONFLICT DO NOTHING`, hash, len(puzzles))
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		if _, err := tx.Exec(ctx, `CREATE TEMP TABLE seed (LIKE puzzles INCLUDING DEFAULTS EXCLUDING IDENTITY, ord integer) ON COMMIT DROP`); err != nil {
			return err
		}
		rows := make([][]any, len(puzzles))
		for i, p := range puzzles {
			rows[i] = []any{p.ID, i, p.FEN, p.Moves, p.Rating, p.Deviation, p.Popularity, p.Plays, p.Themes, nullable(p.GameURL), i}
		}
		cols := []string{"id", "number", "fen", "moves", "rating", "deviation", "popularity", "plays", "themes", "game_url", "ord"}
		if _, err := tx.CopyFrom(ctx, pgx.Identifier{"seed"}, cols, pgx.CopyFromRows(rows)); err != nil {
			return err
		}
		tag, err = tx.Exec(ctx, `INSERT INTO puzzles (id, number, fen, moves, rating, deviation, popularity, plays, themes, game_url)
			OVERRIDING SYSTEM VALUE
			SELECT id, (SELECT coalesce(max(number), 0) FROM puzzles) + row_number() OVER (ORDER BY ord),
				fen, moves, rating, deviation, popularity, plays, themes, game_url
			FROM seed s WHERE NOT EXISTS (SELECT 1 FROM puzzles p WHERE p.id = s.id) ORDER BY ord`)
		added = int(tag.RowsAffected())
		return err
	})
	return added, err
}

// Reject marks the puzzles of ids as rejected and every other one as not, so the list can grow
// or shrink between versions. It answers how many are rejected.
func (s *Store) Reject(ctx context.Context, ids []string) (int, error) {
	if ids == nil {
		ids = []string{}
	}
	if _, err := s.pool.Exec(ctx, `UPDATE puzzles SET rejected = (id = ANY($1)) WHERE rejected <> (id = ANY($1))`, ids); err != nil {
		return 0, err
	}
	var n int
	err := s.pool.QueryRow(ctx, `SELECT count(*) FROM puzzles WHERE rejected`).Scan(&n)
	return n, err
}

func nullable(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

const puzzleCols = `id, number, fen, moves, rating, deviation, popularity, plays, themes, coalesce(game_url, '')`

func scanPuzzle(row pgx.Row) (puzzle.Puzzle, error) {
	var p puzzle.Puzzle
	err := row.Scan(&p.ID, &p.Number, &p.FEN, &p.Moves, &p.Rating, &p.Deviation, &p.Popularity, &p.Plays, &p.Themes, &p.GameURL)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, ErrNotFound
	}
	return p, err
}

// Get is one puzzle.
func (s *Store) Get(ctx context.Context, id string) (puzzle.Puzzle, error) {
	return scanPuzzle(s.pool.QueryRow(ctx, `SELECT `+puzzleCols+` FROM puzzles WHERE id = $1`, id))
}

// Next is a random puzzle the player has not tried. Rated, it aims above their rating by the
// climb (puzzle.Climb: harder with each first-try solve in a row), then looks wider around that.
// A level looks in a slice of its band that rises with the player's first-try solves there.
func (s *Store) Next(ctx context.Context, user uuid.UUID, f Filter) (puzzle.Puzzle, error) {
	var windows [][2]int
	if f.Max > 0 {
		var solved int
		if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM attempts a JOIN puzzles p ON p.id = a.puzzle_id
			WHERE a.user_id = $1 AND a.correct AND NOT a.hint AND NOT a.solution_shown
			AND p.rating >= $2 AND p.rating < $3`, user, f.Min, f.Max).Scan(&solved); err != nil {
			return puzzle.Puzzle{}, err
		}
		windows = puzzle.LevelWindows(f.Min, f.Max, solved)
	} else {
		r, streak, err := s.climb(ctx, user)
		if err != nil {
			return puzzle.Puzzle{}, err
		}
		windows = puzzle.Windows(round(r.Rating), streak, f.Min)
	}
	for _, w := range windows {
		p, err := scanPuzzle(s.pool.QueryRow(ctx, `SELECT `+puzzleCols+` FROM puzzles p
			WHERE NOT rejected AND rating BETWEEN $2 AND $3 AND ($4::text = '' OR themes @> ARRAY[$4::text])
			AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = $1 AND a.puzzle_id = p.id)
			ORDER BY random() LIMIT 1`, user, w[0], w[1], f.Theme))
		if !errors.Is(err, ErrNotFound) {
			return p, err
		}
	}
	return puzzle.Puzzle{}, ErrNotFound
}

// climb is the player's rating and current streak of first-try solves.
func (s *Store) climb(ctx context.Context, user uuid.UUID) (puzzle.Rating, int, error) {
	r, streak := puzzle.Start, 0
	err := s.pool.QueryRow(ctx, `SELECT rating, deviation, streak FROM ratings WHERE user_id = $1`, user).
		Scan(&r.Rating, &r.Deviation, &streak)
	if errors.Is(err, pgx.ErrNoRows) {
		return puzzle.Start, 0, nil
	}
	return r, streak, err
}

// Filter narrows Next: a theme, and a rating band [Min, Max) for a level (Max 0: near the
// player's rating, from Min up).
type Filter struct {
	Theme    string
	Min, Max int
}

// Run is a ladder of up to n puzzles for Storm or Rush, easiest first, tried before or not: from
// puzzle.RunStart below the player's rating up by puzzle.RunStep a step, squeezed so the ladder
// ends inside the set. Steps the set has no puzzle for are filled from the puzzles above its start.
func (s *Store) Run(ctx context.Context, user uuid.UUID, n int) ([]puzzle.Puzzle, error) {
	r, err := s.Rating(ctx, user)
	if err != nil {
		return nil, err
	}
	var top int
	if err := s.pool.QueryRow(ctx, `SELECT coalesce(max(rating), 0) FROM puzzles WHERE NOT rejected`).Scan(&top); err != nil {
		return nil, err
	}
	start, step := puzzle.RunLadder(round(r.Rating), top, n)
	rows, err := s.pool.Query(ctx, `SELECT r.* FROM generate_series(0, $1 - 1) AS i
		CROSS JOIN LATERAL (SELECT `+puzzleCols+` FROM puzzles
			WHERE NOT rejected AND rating BETWEEN $2 + i * $3 - 100 AND $2 + i * $3 + 100 ORDER BY random() LIMIT 1) r
		ORDER BY i`, n, start, step)
	if err != nil {
		return nil, err
	}
	ladder, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (puzzle.Puzzle, error) { return scanPuzzle(r) })
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	out := ladder[:0]
	for _, p := range ladder {
		if !seen[p.ID] {
			seen[p.ID] = true
			out = append(out, p)
		}
	}
	if len(out) < n {
		ids := make([]string, 0, len(out))
		for id := range seen {
			ids = append(ids, id)
		}
		// From above the ladder's foot, so a short ladder is not padded with easy puzzles.
		rows, err := s.pool.Query(ctx, `SELECT `+puzzleCols+` FROM puzzles WHERE id <> ALL($1) AND NOT rejected
			AND rating >= $3 - 100 ORDER BY random() LIMIT $2`, ids, n-len(out), start)
		if err != nil {
			return nil, err
		}
		more, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (puzzle.Puzzle, error) { return scanPuzzle(r) })
		if err != nil {
			return nil, err
		}
		out = append(out, more...)
	}
	// The steps' windows overlap, so their picks are sorted for a ladder that only rises.
	slices.SortStableFunc(out, func(a, b puzzle.Puzzle) int { return a.Rating - b.Rating })
	return out, nil
}

// Deleted reports whether the user's account was deleted (user.deleted).
func (s *Store) Deleted(ctx context.Context, user uuid.UUID) (bool, error) {
	var gone bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM deleted_users WHERE user_id = $1)`, user).Scan(&gone)
	return gone, err
}

// DeleteUser deletes everything kept for a user whose account was deleted (user.deleted): their
// rating, first attempts and runs. Deleting again deletes nothing.
func (s *Store) DeleteUser(ctx context.Context, user uuid.UUID) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			// The tombstone: from here on the user's old tokens are turned away (Deleted).
			`INSERT INTO deleted_users (user_id) VALUES ($1) ON CONFLICT DO NOTHING`,
			// Events already sent keep the user's attempts; those still to send go out first.
			`DELETE FROM outbox WHERE published_at IS NOT NULL AND envelope->'data'->>'user_id' = $1::text`,
			`DELETE FROM attempts WHERE user_id = $1`,
			`DELETE FROM runs WHERE user_id = $1`,
			`DELETE FROM ratings WHERE user_id = $1`,
		} {
			if _, err := tx.Exec(ctx, q, user); err != nil {
				return err
			}
		}
		return nil
	})
}

// RunScore is a finished run, as the app files it.
type RunScore struct {
	ID                                     uuid.UUID
	Mode                                   string
	Score, Mistakes, BestCombo, DurationMS int
}

// Best is a player's best run in a mode.
type Best struct {
	Score int
	At    time.Time
	Runs  int
}

// FileRun stores a run once (by its id: filing it again changes nothing) and answers the
// player's best in its mode, and whether this run set it when it was filed.
func (s *Store) FileRun(ctx context.Context, user uuid.UUID, r RunScore) (Best, bool, error) {
	var best Best
	var newBest bool
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO runs (id, user_id, mode, score, mistakes, best_combo, duration_ms)
			VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`, r.ID, user, r.Mode, r.Score, r.Mistakes, r.BestCombo, r.DurationMS); err != nil {
			return err
		}
		// As stored (a resent run keeps its first numbers): a best when no earlier run scored as much.
		if err := tx.QueryRow(ctx, `SELECT NOT EXISTS (SELECT 1 FROM runs o WHERE o.user_id = r.user_id
				AND o.mode = r.mode AND o.id <> r.id AND o.at <= r.at AND o.score >= r.score)
			FROM runs r WHERE r.id = $1 AND r.user_id = $2 AND r.mode = $3`, r.ID, user, r.Mode).Scan(&newBest); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrRunTaken
			}
			return err
		}
		return tx.QueryRow(ctx, `SELECT score, at, count(*) OVER () FROM runs WHERE user_id = $1 AND mode = $2
			ORDER BY score DESC, at LIMIT 1`, user, r.Mode).Scan(&best.Score, &best.At, &best.Runs)
	})
	return best, newBest, err
}

// ErrRunTaken: a run id already filed by another player or in another mode.
var ErrRunTaken = errors.New("run id taken")

// ThemeCount is how many puzzles of the set have a theme.
type ThemeCount struct {
	Theme   string
	Puzzles int
}

// Themes is every theme of the set, most puzzles first.
func (s *Store) Themes(ctx context.Context) ([]ThemeCount, error) {
	rows, err := s.pool.Query(ctx, `SELECT t, count(*) FROM puzzles, unnest(themes) AS t GROUP BY t ORDER BY 2 DESC, 1`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (ThemeCount, error) {
		var t ThemeCount
		err := r.Scan(&t.Theme, &t.Puzzles)
		return t, err
	})
}

// Tried counts first attempts under a key: a theme, or a band's lowest rating.
type Tried[K any] struct {
	Key           K
	Tried, Solved int
}

// Progress is a player's first attempts by theme and by 200-point band, and their best runs.
type Progress struct {
	Themes      []Tried[string]
	Bands       []Tried[int]
	Storm, Rush *Best
}

// Progress reads the player's progress.
func (s *Store) Progress(ctx context.Context, user uuid.UUID) (Progress, error) {
	var out Progress
	rows, err := s.pool.Query(ctx, `SELECT t, count(*), count(*) FILTER (WHERE a.correct)
		FROM attempts a JOIN puzzles p ON p.id = a.puzzle_id, unnest(p.themes) AS t
		WHERE a.user_id = $1 GROUP BY t ORDER BY 1`, user)
	if err != nil {
		return out, err
	}
	if out.Themes, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Tried[string], error) {
		var t Tried[string]
		err := r.Scan(&t.Key, &t.Tried, &t.Solved)
		return t, err
	}); err != nil {
		return out, err
	}
	rows, err = s.pool.Query(ctx, `SELECT p.rating / 200 * 200, count(*), count(*) FILTER (WHERE a.correct)
		FROM attempts a JOIN puzzles p ON p.id = a.puzzle_id WHERE a.user_id = $1 GROUP BY 1 ORDER BY 1`, user)
	if err != nil {
		return out, err
	}
	if out.Bands, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Tried[int], error) {
		var t Tried[int]
		err := r.Scan(&t.Key, &t.Tried, &t.Solved)
		return t, err
	}); err != nil {
		return out, err
	}
	rows, err = s.pool.Query(ctx, `SELECT DISTINCT ON (mode) mode, score, at, count(*) OVER (PARTITION BY mode)
		FROM runs WHERE user_id = $1 ORDER BY mode, score DESC, at`, user)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var mode string
		var b Best
		if err := rows.Scan(&mode, &b.Score, &b.At, &b.Runs); err != nil {
			return out, err
		}
		if mode == "storm" {
			out.Storm = &b
		} else {
			out.Rush = &b
		}
	}
	return out, rows.Err()
}

// dailyPool is where the daily puzzle comes from: popular, from 1200 to 2000.
const dailyPool = `popularity >= 90 AND rating BETWEEN 1200 AND 2000`

// Daily is the puzzle of a date (YYYY-MM-DD): the same for everyone, from the date alone. With no
// puzzle in the daily pool, any puzzle is picked the same way.
func (s *Store) Daily(ctx context.Context, date string) (puzzle.Puzzle, error) {
	where, n, err := s.dailyPool(ctx)
	if err != nil {
		return puzzle.Puzzle{}, err
	}
	return s.dailyAt(ctx, where, n, date)
}

// dailyPool is the pool the daily puzzles come from now, and its size.
func (s *Store) dailyPool(ctx context.Context) (string, int, error) {
	for _, where := range []string{dailyPool, "true"} {
		var n int
		if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM puzzles WHERE `+where).Scan(&n); err != nil {
			return "", 0, err
		}
		if n > 0 {
			return where, n, nil
		}
	}
	return "", 0, ErrNotFound
}

// dailyAt is the date's puzzle: the pool's puzzle at the date's place, or, when that one is
// rejected, the next one of the pool that is not (round to the start), so other days keep theirs.
func (s *Store) dailyAt(ctx context.Context, where string, n int, date string) (puzzle.Puzzle, error) {
	return scanPuzzle(s.pool.QueryRow(ctx, `WITH pool AS (SELECT *, row_number() OVER (ORDER BY number) - 1 AS place FROM puzzles WHERE `+where+`)
		SELECT `+puzzleCols+` FROM pool WHERE NOT rejected OR place = $1
		ORDER BY rejected, (place - $1 + $2) % $2 LIMIT 1`, puzzle.DailyIndex(date, n), n))
}

// DailyDay is a day of the calendar: its puzzle and the player's first attempt at it.
type DailyDay struct {
	Date   string
	Puzzle puzzle.Puzzle
	// State is solved, missed or untried.
	State string
}

// DailyMonth is the daily puzzle of each date, in order, with how the player's first attempt went.
func (s *Store) DailyMonth(ctx context.Context, user uuid.UUID, dates []string) ([]DailyDay, error) {
	where, n, err := s.dailyPool(ctx)
	if err != nil {
		return nil, err
	}
	days := make([]DailyDay, len(dates))
	ids := make([]string, len(dates))
	for i, d := range dates {
		p, err := s.dailyAt(ctx, where, n, d)
		if err != nil {
			return nil, err
		}
		days[i] = DailyDay{Date: d, Puzzle: p, State: "untried"}
		ids[i] = p.ID
	}
	rows, err := s.pool.Query(ctx, `SELECT puzzle_id, correct FROM attempts WHERE user_id = $1 AND puzzle_id = ANY($2)`, user, ids)
	if err != nil {
		return nil, err
	}
	first := map[string]bool{}
	var id string
	var correct bool
	if _, err := pgx.ForEachRow(rows, []any{&id, &correct}, func() error { first[id] = correct; return nil }); err != nil {
		return nil, err
	}
	for i := range days {
		if ok, tried := first[days[i].Puzzle.ID]; tried {
			days[i].State = map[bool]string{true: "solved", false: "missed"}[ok]
		}
	}
	return days, nil
}

// Rating is the player's rating; a player with no attempt yet has puzzle.Start.
func (s *Store) Rating(ctx context.Context, user uuid.UUID) (puzzle.Rating, error) {
	r := puzzle.Start
	err := s.pool.QueryRow(ctx, `SELECT rating, deviation FROM ratings WHERE user_id = $1`, user).Scan(&r.Rating, &r.Deviation)
	if errors.Is(err, pgx.ErrNoRows) {
		return puzzle.Start, nil
	}
	return r, err
}

// Try is an attempt as the player sent it.
type Try struct {
	Moves         []string
	Hint          bool
	SolutionShown bool
}

// Outcome is the verdict on an attempt.
type Outcome struct {
	Correct      bool
	Rated        bool
	RatingBefore int
	Rating       puzzle.Rating
	Streak       int
}

// Attempt decides an attempt. The first at a puzzle is stored with the player's new rating and
// a puzzle.attempted event, in one transaction; sending it again answers the same. A later,
// different attempt is only checked: nothing changes.
func (s *Store) Attempt(ctx context.Context, user uuid.UUID, p puzzle.Puzzle, try Try) (Outcome, error) {
	solved, err := puzzle.Check(p, try.Moves)
	if err != nil {
		return Outcome{}, err
	}
	correct := solved && !try.SolutionShown
	var out Outcome
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// One attempt at a time per player: their rating row is the lock.
		if _, err := tx.Exec(ctx, `INSERT INTO ratings (user_id, rating, deviation) VALUES ($1, $2, $3)
			ON CONFLICT DO NOTHING`, user, puzzle.Start.Rating, puzzle.Start.Deviation); err != nil {
			return err
		}
		var r puzzle.Rating
		var peak *int
		var streak, longest int
		if err := tx.QueryRow(ctx, `SELECT rating, deviation, peak, streak, longest_streak FROM ratings
			WHERE user_id = $1 FOR UPDATE`, user).Scan(&r.Rating, &r.Deviation, &peak, &streak, &longest); err != nil {
			return err
		}

		var first Try
		var stored Outcome
		err := tx.QueryRow(ctx, `SELECT moves, hint, solution_shown, correct, rated, rating_before, rating_after, streak
			FROM attempts WHERE user_id = $1 AND puzzle_id = $2`, user, p.ID).Scan(&first.Moves, &first.Hint, &first.SolutionShown,
			&stored.Correct, &stored.Rated, &stored.RatingBefore, new(int), &stored.Streak)
		switch {
		case err == nil && slices.EqualFunc(first.Moves, try.Moves, strings.EqualFold) &&
			first.Hint == try.Hint && first.SolutionShown == try.SolutionShown:
			stored.Rating = r // the same request again: its answer, with today's rating
			out = stored
			return nil
		case err == nil:
			out = Outcome{Correct: correct, RatingBefore: round(r.Rating), Rating: r, Streak: streak}
			return nil
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}

		out = Outcome{Correct: correct, Rated: !try.Hint && !try.SolutionShown, RatingBefore: round(r.Rating), Rating: r}
		if out.Rated {
			// Ratings begun when a new player started at a deviation of 200 settle as a new one would now.
			r.Deviation = math.Min(r.Deviation, puzzle.Start.Deviation)
			score := 0.0
			if correct {
				score = 1
			}
			out.Rating = puzzle.Rate(r, puzzle.Result{Rating: float64(p.Rating), Deviation: float64(p.Deviation), Score: score})
		}
		if correct && !try.Hint {
			out.Streak = streak + 1
		}
		after := round(out.Rating.Rating)
		if _, err := tx.Exec(ctx, `INSERT INTO attempts (user_id, puzzle_id, moves, hint, solution_shown, correct, rated,
			rating_before, rating_after, streak) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			user, p.ID, try.Moves, try.Hint, try.SolutionShown, correct, out.Rated, out.RatingBefore, after, out.Streak); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE ratings SET rating = $2, deviation = $3, streak = $4,
			solved = solved + $5::int, failed = failed + 1 - $5::int,
			peak = CASE WHEN $6 AND (peak IS NULL OR $7 > peak) THEN $7 ELSE peak END,
			peak_at = CASE WHEN $6 AND (peak IS NULL OR $7 > peak) THEN now() ELSE peak_at END,
			longest_streak = greatest(longest_streak, $4),
			longest_streak_at = CASE WHEN $4 > longest_streak THEN now() ELSE longest_streak_at END
			WHERE user_id = $1`, user, out.Rating.Rating, out.Rating.Deviation, out.Streak, boolInt(correct), out.Rated, after); err != nil {
			return err
		}
		return addEvent(ctx, tx, "puzzle.attempted", map[string]any{
			"user_id": user, "puzzle_id": p.ID, "correct": correct, "rated": out.Rated,
			"rating_before": out.RatingBefore, "rating_after": after, "attempted_at": time.Now().UTC(),
		})
	})
	return out, err
}

func round(f float64) int { return int(math.Round(f)) }

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

// Dated is a number and when it was reached.
type Dated struct {
	Value int
	At    time.Time
}

// Summary is one first attempt, for the player's sheet.
type Summary struct {
	PuzzleID     string
	Number       int
	Themes       []string
	Correct      bool
	Rated        bool
	RatingChange int
	At           time.Time
}

// Record is the player's rating, streaks and latest attempts.
type Record struct {
	Rating        puzzle.Rating
	Peak          *Dated
	Streak        int
	LongestStreak *Dated
	Solved        int
	Failed        int
	Recent        []Summary
}

// Record is the player's record; a player with no attempt yet has puzzle.Start and nothing else.
func (s *Store) Record(ctx context.Context, user uuid.UUID) (Record, error) {
	rec := Record{Rating: puzzle.Start, Recent: []Summary{}}
	var peak, longest *int
	var peakAt, longestAt *time.Time
	err := s.pool.QueryRow(ctx, `SELECT rating, deviation, peak, peak_at, streak, nullif(longest_streak, 0),
		longest_streak_at, solved, failed FROM ratings WHERE user_id = $1`, user).Scan(&rec.Rating.Rating, &rec.Rating.Deviation,
		&peak, &peakAt, &rec.Streak, &longest, &longestAt, &rec.Solved, &rec.Failed)
	if errors.Is(err, pgx.ErrNoRows) {
		return rec, nil
	}
	if err != nil {
		return rec, err
	}
	if peak != nil && peakAt != nil {
		rec.Peak = &Dated{*peak, *peakAt}
	}
	if longest != nil && longestAt != nil {
		rec.LongestStreak = &Dated{*longest, *longestAt}
	}
	rows, err := s.pool.Query(ctx, `SELECT a.puzzle_id, p.number, p.themes, a.correct, a.rated, a.rating_after - a.rating_before, a.at
		FROM attempts a JOIN puzzles p ON p.id = a.puzzle_id WHERE a.user_id = $1 ORDER BY a.at DESC LIMIT 30`, user)
	if err != nil {
		return rec, err
	}
	rec.Recent, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (Summary, error) {
		var s Summary
		err := r.Scan(&s.PuzzleID, &s.Number, &s.Themes, &s.Correct, &s.Rated, &s.RatingChange, &s.At)
		return s, err
	})
	return rec, err
}

// Point is the player's rating at the end of a day (UTC).
type Point struct {
	Date   time.Time
	Rating int
}

// History is the rating at the end of each day with a rated attempt in the last `days` days,
// oldest first.
func (s *Store) History(ctx context.Context, user uuid.UUID, days int) ([]Point, error) {
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT ON (day) day, rating_after FROM (
			SELECT (at AT TIME ZONE 'UTC')::date AS day, rating_after, at FROM attempts
			WHERE user_id = $1 AND rated AND at >= now() - make_interval(days => $2)) a
		ORDER BY day, at DESC`, user, days)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Point, error) {
		var p Point
		err := r.Scan(&p.Date, &p.Rating)
		return p, err
	})
}

// Event is an outbox row to publish.
type Event struct {
	ID       uuid.UUID
	Type     string
	Envelope []byte
}

// addEvent writes an event in tx, wrapped in the envelope of contracts/events.
func addEvent(ctx context.Context, tx pgx.Tx, kind string, data map[string]any) error {
	id := uuid.Must(uuid.NewV7())
	env, err := json.Marshal(map[string]any{
		"id": id, "type": kind, "occurred_at": time.Now().UTC(), "trace_id": traceID(ctx), "data": data,
	})
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO outbox (id, type, envelope) VALUES ($1, $2, $3)`, id, kind, env)
	return err
}

// traceID is the request's trace, or a new one for work no request started.
func traceID(ctx context.Context) string {
	if sc := trace.SpanContextFromContext(ctx); sc.IsValid() {
		return sc.TraceID().String()
	}
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Unpublished returns up to n events not yet published, oldest first.
func (s *Store) Unpublished(ctx context.Context, n int) ([]Event, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, type, envelope FROM outbox WHERE published_at IS NULL
		ORDER BY created_at, id LIMIT $1`, n)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (Event, error) {
		var e Event
		err := r.Scan(&e.ID, &e.Type, &e.Envelope)
		return e, err
	})
}

// MarkPublished records that the broker accepted these events.
func (s *Store) MarkPublished(ctx context.Context, ids []uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `UPDATE outbox SET published_at = now() WHERE id = ANY($1)`, ids)
	return err
}
