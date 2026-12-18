// Command server runs the service. `server healthcheck` is used by the Docker HEALTHCHECK.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/app"
	"github.com/google/uuid"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/accounts"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/auth"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/authprofile"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/broker"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/cache"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/config"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/countries"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/explorer"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/importer"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/otbindex"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/outbox"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/players"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/reviews"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/sites"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/telemetry"
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		os.Exit(healthcheck())
	}
	if err := run(); err != nil {
		slog.Error("fatal", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	log := telemetry.NewLogger(os.Stdout, cfg.ServiceName)
	slog.SetDefault(log)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	shutdownTracing, err := telemetry.SetupTracing(ctx, cfg.ServiceName)
	if err != nil {
		return fmt.Errorf("tracing: %w", err)
	}
	defer func() { _ = shutdownTracing(context.Background()) }()

	if cfg.MigrateOnStart {
		if err := store.Migrate(cfg.DatabaseURL); err != nil {
			return err
		}
	}
	db, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer db.Close()
	mq, err := broker.Dial(cfg.RabbitURL)
	if err != nil {
		return err
	}
	defer mq.Close()
	// Bound before the relay can publish an import, so none is dropped on a first start.
	if err := mq.Declare(importer.Queue, importer.Event); err != nil {
		return fmt.Errorf("rabbitmq: %w", err)
	}
	// Bound at start too: a user.deleted published before this consumer runs is kept for it.
	if err := mq.Declare(accounts.Queue, accounts.Event); err != nil {
		return fmt.Errorf("rabbitmq: %w", err)
	}
	verifier, err := auth.NewVerifier(ctx, cfg.JWKSURL, cfg.Issuer)
	if err != nil {
		return err
	}
	answers, err := cache.New(cfg.RedisURL)
	if err != nil {
		return err
	}
	defer answers.Close()
	// A player's Lichess token comes from auth-profile, directly, never through the gateway.
	tokens := authprofile.New(cfg.AuthProfileURL, cfg.InternalToken)
	explore := &explorer.Explorer{
		Base: cfg.ExplorerURL, Lichess: cfg.LichessURL, UserAgent: cfg.UserAgent, Cache: answers,
		Tokens: explorer.TokensFunc(func(ctx context.Context, user uuid.UUID) (string, error) {
			t, err := tokens.LichessToken(ctx, user)
			if errors.Is(err, authprofile.ErrNoLichess) {
				return "", explorer.ErrNoToken
			}
			return t, err
		}),
	}

	// The relay, the import workers and the HTTP server run together; if one stops, all stop.
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	errc := make(chan error, cfg.ImportWorkers+2)
	// Everything that uses the database and the broker, waited for before they close.
	var running sync.WaitGroup
	running.Add(2 + cfg.ImportWorkers)
	// Games saved before "My games" existed are indexed in the background, a hundred at a time.
	go func() {
		defer running.Done()
		for ctx.Err() == nil {
			n, err := db.Backfill(ctx, 100)
			if err != nil && ctx.Err() == nil {
				log.Warn("indexing old games", "error", err)
			}
			if n == 0 || err != nil {
				select {
				case <-ctx.Done():
				case <-time.After(30 * time.Second):
				}
			}
		}
	}()
	go func() {
		defer running.Done()
		(&outbox.Relay{Store: db, Pub: mq, Log: log, Every: 500 * time.Millisecond}).Run(ctx)
	}()
	// Lichess's broadcast database, loaded month by month, a day apart: over-the-board imports
	// read it first.
	var index sites.OTBIndex
	if cfg.BroadcastDBURL != "" {
		index = db
		running.Add(1)
		go func() {
			defer running.Done()
			otbindex.Run(ctx, &sites.BroadcastDB{Base: cfg.BroadcastDBURL, UserAgent: cfg.UserAgent}, db, log, 24*time.Hour)
		}()
	}
	worker := &importer.Worker{Store: db, Log: log, Batch: 50, Sites: map[string]sites.Fetcher{
		"lichess":  &sites.Lichess{Base: cfg.LichessURL, UserAgent: cfg.UserAgent},
		"chesscom": &sites.ChessCom{Base: cfg.ChessComURL, UserAgent: cfg.UserAgent},
		"otb":      &sites.Broadcasts{Base: cfg.LichessURL, UserAgent: cfg.UserAgent, Index: index},
	}}
	for i := 0; i < cfg.ImportWorkers; i++ {
		go func() {
			defer running.Done()
			errc <- fmt.Errorf("import worker: %w", mq.Consume(ctx, importer.Queue, importer.Event, 1, worker.Handle))
		}()
	}

	running.Add(1)
	go func() {
		defer running.Done()
		filer := &reviews.Handler{Store: db, Log: log}
		errc <- fmt.Errorf("review consumer: %w", mq.Consume(ctx, reviews.Queue, reviews.Event, 10, filer.Handle))
	}()

	running.Add(1)
	go func() {
		defer running.Done()
		gone := &accounts.Handler{Store: db, Log: log, Forget: tokens.Forget}
		errc <- fmt.Errorf("user.deleted consumer: %w", mq.Consume(ctx, accounts.Queue, accounts.Event, 10, gone.Handle))
	}()

	// The archives' players' countries, looked up in the background once their games are filed.
	directory := &players.Directory{Lichess: cfg.LichessURL, ChessCom: cfg.ChessComURL, UserAgent: cfg.UserAgent, Cache: answers}
	running.Add(1)
	go func() {
		defer running.Done()
		(&countries.Resolver{
			Store:    db,
			Lichess:  (&sites.Lichess{Base: cfg.LichessURL, UserAgent: cfg.UserAgent}).Flags,
			ChessCom: (&sites.ChessCom{Base: cfg.ChessComURL, UserAgent: cfg.UserAgent}).Country,
			Fide:     directory.Federation,
			Log:      log, Idle: time.Minute,
		}).Run(ctx)
	}()

	srv := &http.Server{
		Addr: ":" + cfg.Port,
		Handler: app.New(app.Options{
			Service: cfg.ServiceName, Store: db, Broker: mq, Verifier: verifier, Log: log, MaxImport: cfg.MaxImport,
			Explorer: explore,
			Players:  directory,
		}),
		ReadHeaderTimeout: 5 * time.Second,
		// Requests live in ctx, so stopping ends the import streams instead of waiting on them.
		BaseContext: func(net.Listener) context.Context { return ctx },
	}
	go func() { errc <- srv.ListenAndServe() }()
	log.Info("listening", "port", cfg.Port, "import_workers", cfg.ImportWorkers)

	var runErr error
	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) && ctx.Err() == nil {
			runErr = err
		}
	case <-ctx.Done():
		log.Info("shutting down")
	}
	// Cancelling ends the workers, the relay and the import streams; then the server answers
	// what is left in flight, and the workers finish before the database and broker close.
	cancel()
	sctx, done := context.WithTimeout(context.Background(), 8*time.Second)
	defer done()
	if err := srv.Shutdown(sctx); err != nil && runErr == nil {
		runErr = err
	}
	running.Wait()
	return runErr
}

func healthcheck() int {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8085"
	}
	client := http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get("http://127.0.0.1:" + port + "/health/live")
	if err != nil {
		return 1
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}
