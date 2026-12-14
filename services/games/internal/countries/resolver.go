package countries

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
)

// Store keeps what was found (contract: the archive's countries).
type Store interface {
	MissingCountries(ctx context.Context, site string, limit int) ([]string, error)
	SetCountries(ctx context.Context, site string, found map[string]*string) error
	RetryCountries(ctx context.Context, site string, keys []string, after time.Time) error
}

// retryAfter is how long a player whose look-up failed waits before it is tried again.
const retryAfter = time.Hour

// Resolver looks up the countries of the archives' players in the background, after their games
// are filed: Lichess usernames 300 to a request, Chess.com usernames and FIDE ids one at a time.
type Resolver struct {
	Store    Store
	Lichess  func(ctx context.Context, usernames []string) (map[string]string, error)
	ChessCom func(ctx context.Context, username string) (string, error)
	// Fide answers a FIDE id's federation; "" when FIDE knows none.
	Fide func(ctx context.Context, id string) (string, error)
	Log  *slog.Logger
	// Idle is the pause when nothing is left to look up, or after a failure.
	Idle time.Duration
}

// Run looks up countries until ctx ends.
func (r *Resolver) Run(ctx context.Context) {
	for ctx.Err() == nil {
		n, err := r.Step(ctx)
		if err != nil && ctx.Err() == nil {
			r.Log.Warn("looking up players' countries", "error", err)
		}
		if n == 0 || err != nil {
			select {
			case <-ctx.Done():
			case <-time.After(r.Idle):
			}
		}
	}
}

// Step looks up one batch from each site and answers how many players it settled. A player whose
// look-up fails waits retryAfter, so one never holds up the rest; three failures in a row (the
// site is down or limiting us) end that site's batch, its other players left for the next step.
func (r *Resolver) Step(ctx context.Context) (int, error) {
	settled := 0
	var errs []error
	run := func(site string, limit int, look func(keys []string, found map[string]*string) (failed []string, err error)) {
		keys, err := r.Store.MissingCountries(ctx, site, limit)
		if err != nil || len(keys) == 0 {
			errs = append(errs, err)
			return
		}
		found := make(map[string]*string, len(keys))
		failed, lookErr := look(keys, found)
		if len(found) > 0 {
			errs = append(errs, r.Store.SetCountries(ctx, site, found))
			settled += len(found)
		}
		if len(failed) > 0 && ctx.Err() == nil {
			errs = append(errs, r.Store.RetryCountries(ctx, site, failed, time.Now().Add(retryAfter)))
		}
		if lookErr != nil {
			errs = append(errs, fmt.Errorf("%s: %w", site, lookErr))
		}
	}
	run("lichess", 300, func(keys []string, found map[string]*string) ([]string, error) {
		flags, err := r.Lichess(ctx, keys)
		if err != nil {
			return keys, err
		}
		for key, flag := range flags {
			found[key] = code(FromLichess(flag))
		}
		return nil, nil
	})
	one := func(read func(context.Context, string) (string, error), norm func(string) string) func([]string, map[string]*string) ([]string, error) {
		return func(keys []string, found map[string]*string) ([]string, error) {
			var failed []string
			var errs []error
			inARow := 0
			for _, key := range keys {
				raw, err := read(ctx, key)
				if err != nil {
					failed = append(failed, key)
					errs = append(errs, err)
					if inARow++; inARow == 3 || ctx.Err() != nil {
						break
					}
					continue
				}
				inARow = 0
				found[key] = code(norm(raw))
			}
			return failed, errors.Join(errs...)
		}
	}
	run("chesscom", 50, one(r.ChessCom, FromChessCom))
	run("fide", 50, one(r.Fide, FromFide))
	return settled, errors.Join(errs...)
}

// code is a country to store: nil for none.
func code(c string) *string {
	if c == "" {
		return nil
	}
	return &c
}
