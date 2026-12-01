// Package otbindex keeps Lichess's broadcast database loaded: every month the database has and
// the index lacks is read and loaded, oldest first, so the index always ends at one day before
// which it holds every broadcast game (sites.OTBIndex).
package otbindex

import (
	"context"
	"log/slog"
	"time"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
)

// Source is the broadcast database (sites.BroadcastDB).
type Source interface {
	Months(ctx context.Context) ([]string, error)
	Read(ctx context.Context, month string, emit func(sites.OTBGame) error) error
}

// Index is where months are loaded (store.Store).
type Index interface {
	OTBMonths(ctx context.Context) (map[string]bool, error)
	LoadOTBMonth(ctx context.Context, month string, games []sites.OTBGame) error
}

// Load loads the months the index lacks, oldest first, and stops at the first that fails, so no
// month is skipped; it answers how many it loaded.
func Load(ctx context.Context, src Source, idx Index, log *slog.Logger) (int, error) {
	months, err := src.Months(ctx)
	if err != nil {
		return 0, err
	}
	have, err := idx.OTBMonths(ctx)
	if err != nil {
		return 0, err
	}
	loaded := 0
	for _, m := range months {
		if have[m] {
			continue
		}
		var games []sites.OTBGame
		if err := src.Read(ctx, m, func(g sites.OTBGame) error {
			games = append(games, g)
			return nil
		}); err != nil {
			return loaded, err
		}
		if err := idx.LoadOTBMonth(ctx, m, games); err != nil {
			return loaded, err
		}
		loaded++
		log.InfoContext(ctx, "broadcast month loaded", "month", m, "games", len(games))
	}
	return loaded, nil
}

// Run loads now, then every `every`, until ctx ends. A failure is logged and tried again next time.
func Run(ctx context.Context, src Source, idx Index, log *slog.Logger, every time.Duration) {
	for {
		if _, err := Load(ctx, src, idx, log); err != nil && ctx.Err() == nil {
			log.WarnContext(ctx, "broadcast database", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(every):
		}
	}
}
