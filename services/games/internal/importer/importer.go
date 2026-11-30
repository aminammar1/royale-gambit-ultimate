// Package importer runs import jobs: it consumes import.requested, reads the username's games
// from the site, saves the new ones in batches and keeps the job's counts up to date, then ends
// the job as done or failed (which writes game.imported).
package importer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/broker"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/pgn"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

// Queue and Event name what the worker consumes.
const (
	Queue = "games.import-requested"
	Event = "import.requested"
)

var siteNames = map[string]string{"lichess": "Lichess", "chesscom": "Chess.com", "otb": "Lichess's broadcasts"}

// hosts says which site each import reads, so imports that read the same site wait for each other.
var hosts = map[string]string{"lichess": "lichess", "chesscom": "chesscom", "otb": "lichess"}

// Worker imports games for jobs.
type Worker struct {
	Store *store.Store
	Sites map[string]sites.Fetcher
	Log   *slog.Logger
	// Batch is how many games are saved per transaction (and per progress update) at most.
	Batch int
	// Every is how long games may wait to be saved (and counted) when they come slowly, one
	// request each; 2 seconds when 0.
	Every time.Duration

	// siteLocks keeps to one fetch at a time per site, whatever the number of workers: Lichess
	// asks API clients for one request at a time, and Chess.com limits parallel ones.
	siteLocks sync.Map
}

// Task is one delivery of an import.requested event.
type Task struct {
	EventID uuid.UUID
	JobID   uuid.UUID
	TraceID string
	// Retry: this delivery follows a failed one. Last: no retry follows it.
	Retry, Last bool
}

func (w *Worker) siteLock(site string) *sync.Mutex {
	m, _ := w.siteLocks.LoadOrStore(site, &sync.Mutex{})
	return m.(*sync.Mutex)
}

// Handle is the broker handler: it reads the envelope and runs the job. An error asks for a
// retry; a job that cannot succeed (no such player) ends as failed and is not an error. A
// message that is no import.requested goes to the dead letters, to be looked at.
func (w *Worker) Handle(ctx context.Context, d amqp.Delivery) error {
	var env struct {
		ID      uuid.UUID `json:"id"`
		Type    string    `json:"type"`
		TraceID string    `json:"trace_id"`
		Data    struct {
			JobID uuid.UUID `json:"job_id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(d.Body, &env); err != nil || env.Type != Event || env.ID == uuid.Nil || env.Data.JobID == uuid.Nil {
		w.Log.WarnContext(ctx, "not an import.requested", "message_id", d.MessageId)
		return broker.ErrPermanent
	}
	tries := broker.Retries(d)
	return w.Run(ctx, Task{
		EventID: env.ID, JobID: env.Data.JobID, TraceID: env.TraceID,
		Retry: d.Redelivered || tries > 0, Last: tries >= broker.MaxRetries,
	})
}

// Run imports one job. A handled event is not run again; a retry takes up an import left running
// (its worker died). On the last try an import that cannot finish is ended as failed, so it is
// never left running with nothing to end it.
func (w *Worker) Run(ctx context.Context, t Task) error {
	err := w.run(ctx, t)
	if err == nil || !t.Last {
		return err
	}
	stop, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	job, jerr := w.Store.Import(stop, t.JobID)
	if jerr != nil {
		return errors.Join(err, jerr)
	}
	if ferr := w.Store.FinishImport(stop, t.JobID, "failed", couldNotRead(job.Site)); ferr != nil {
		return errors.Join(err, ferr)
	}
	return nil
}

func (w *Worker) run(ctx context.Context, t Task) error {
	eventID, jobID, retry := t.EventID, t.JobID, t.Retry
	if done, err := w.Store.Processed(ctx, eventID); err != nil || done {
		return err
	}
	job, err := w.Store.Import(ctx, jobID)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	switch job.Status {
	case "done", "failed":
		_, err := w.Store.MarkProcessed(ctx, eventID)
		return err
	case "queued":
		started, err := w.Store.StartImport(ctx, jobID)
		if err != nil {
			return err
		}
		if !started && !retry {
			return nil // another worker took it a moment ago
		}
	case "running":
		if !retry {
			return nil // another copy of the event is being worked on
		}
	}

	fetcher, ok := w.Sites[job.Site]
	if !ok {
		return w.Store.FinishImport(ctx, jobID, "failed", "This site is not supported.")
	}
	log := w.Log.With("job_id", jobID, "site", job.Site, "user_id", job.Owner, "trace_id", t.TraceID)
	batch := max(w.Batch, 1)
	var pending []*pgn.Game
	fetched, saved, duplicates := 0, 0, 0
	every := w.Every
	if every <= 0 {
		every = 2 * time.Second
	}
	flushed := time.Now()
	flush := func() error {
		flushed = time.Now()
		if len(pending) > 0 {
			res, err := w.Store.SaveGames(ctx, job.Owner, job.Site, &jobID, pending)
			if err != nil {
				return err
			}
			saved += len(res.Saved)
			duplicates += res.Duplicates
			pending = pending[:0]
		}
		return w.Store.ImportProgress(ctx, jobID, fetched, saved, duplicates)
	}
	// A failure to save (the database) is retried; a failure of the site ends the job.
	var saveErr error
	lock := w.siteLock(hosts[job.Site])
	if err := w.waitTurn(ctx, lock, jobID, job.Waiting); err != nil {
		return err
	}
	defer lock.Unlock()
	// Ended while it waited (stalled, or by hand): nothing to read.
	if live, err := w.Store.ImportLive(ctx, jobID); err != nil || !live {
		if err != nil {
			return err
		}
		_, err := w.Store.MarkProcessed(ctx, eventID)
		return err
	}
	// Ended while it reads: the reading stops (checked at most every five seconds).
	readCtx, stopReading := context.WithCancel(ctx)
	defer stopReading()
	var checked time.Time
	stillLive := func() {
		if time.Since(checked) < 5*time.Second {
			return
		}
		checked = time.Now()
		if live, err := w.Store.ImportLive(ctx, jobID); err == nil && !live {
			stopReading()
		}
	}
	// The tournaments an over-the-board import reads between games, at most once a second.
	var stepped time.Time
	fctx := sites.WithSteps(readCtx, func(done, total int) {
		stillLive()
		if done == total || time.Since(stepped) >= time.Second {
			stepped = time.Now()
			if err := w.Store.ImportSearch(ctx, jobID, done, total); err != nil {
				log.WarnContext(ctx, "import progress", "error", err)
			}
		}
	})
	// An over-the-board import does not read again the games the archive has: they count as read
	// and already here.
	if job.Site == "otb" {
		have, err := w.Store.Hashes(ctx, job.Owner, "broadcast:")
		if err != nil {
			return err
		}
		fctx = sites.WithKnown(fctx, func(hash string) bool {
			if !have[hash] {
				return false
			}
			fetched++
			duplicates++
			stillLive()
			return true
		})
	}
	if job.FromYear != nil || job.ToYear != nil {
		from, to := 0, 0
		if job.FromYear != nil {
			from = *job.FromYear
		}
		if job.ToYear != nil {
			to = *job.ToYear
		}
		fctx = sites.WithYears(fctx, from, to)
	}
	fetchErr := fetcher.Fetch(fctx, job.Username, job.MaxGames, func(text string) error {
		stillLive()
		fetched++
		g, err := pgn.One(text)
		if err != nil {
			log.WarnContext(ctx, "skipped a game the site sent", "error", err)
		} else {
			pending = append(pending, g)
		}
		if len(pending) >= batch || time.Since(flushed) >= every {
			saveErr = flush()
			return saveErr
		}
		return nil
	})
	if readCtx.Err() != nil && ctx.Err() == nil {
		// The import was ended while it read: what was saved stays; nothing more to do.
		_, err := w.Store.MarkProcessed(ctx, eventID)
		return err
	}
	if saveErr != nil {
		return saveErr
	}
	if err := flush(); err != nil {
		return err
	}
	if fetchErr != nil {
		reason, final := explain(ctx, fetchErr, job)
		if !final {
			return fetchErr // the database or the network: try again
		}
		log.InfoContext(ctx, "import failed", "reason", reason)
		if err := w.Store.FinishImport(ctx, jobID, "failed", reason); err != nil {
			return err
		}
	} else {
		log.InfoContext(ctx, "import done", "fetched", fetched, "saved", saved, "duplicates", duplicates)
		if err := w.Store.FinishImport(ctx, jobID, "done", ""); err != nil {
			return err
		}
	}
	_, err = w.Store.MarkProcessed(ctx, eventID)
	return err
}

// waitTurn takes the site's lock. While another import holds it, the job says it is waiting, and
// says so again every half minute so a long wait is not taken for a stalled import.
// waiting is what the job said before (a job taken up again after a restart may still say so).
func (w *Worker) waitTurn(ctx context.Context, lock *sync.Mutex, jobID uuid.UUID, waiting bool) error {
	if lock.TryLock() {
		if waiting {
			if err := w.Store.ImportWaiting(ctx, jobID, false); err != nil {
				lock.Unlock()
				return err
			}
		}
		return nil
	}
	if err := w.Store.ImportWaiting(ctx, jobID, true); err != nil {
		return err
	}
	alive := time.Now()
	for !lock.TryLock() {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(250 * time.Millisecond):
		}
		if time.Since(alive) > 30*time.Second {
			alive = time.Now()
			if err := w.Store.ImportWaiting(ctx, jobID, true); err != nil {
				return err
			}
		}
	}
	if err := w.Store.ImportWaiting(ctx, jobID, false); err != nil {
		lock.Unlock()
		return err
	}
	return nil
}

// explain turns a site's error into words for the player; final is false only when this
// service is stopping (its context ended), so the import is retried rather than failed. A site
// that times out is a site failure.
func explain(ctx context.Context, err error, job store.Job) (reason string, final bool) {
	name := siteNames[job.Site]
	switch {
	case ctx.Err() != nil:
		return "", false
	case errors.Is(err, sites.ErrNoSuchPlayer) && job.Site == "otb":
		return fmt.Sprintf("No FIDE player has the id %s.", job.Username), true
	case errors.Is(err, sites.ErrNoSuchPlayer):
		return fmt.Sprintf("No player named %s on %s.", job.Username, name), true
	case errors.Is(err, sites.ErrRateLimited):
		return fmt.Sprintf("%s is asking us to slow down. Try again in a few minutes.", name), true
	}
	return couldNotRead(job.Site), true
}

func couldNotRead(site string) string {
	return fmt.Sprintf("%s could not be read just now. Try again later.", siteNames[site])
}
