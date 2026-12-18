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

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/accounts"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/app"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/auth"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/broker"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/config"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/outbox"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/store"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/telemetry"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/seed"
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
	// The built-in puzzle set, loaded once per seed.
	puzzles, err := seed.Puzzles()
	if err != nil {
		return fmt.Errorf("seed: %w", err)
	}
	added, err := db.Load(ctx, seed.Raw, puzzles)
	if err != nil {
		return fmt.Errorf("loading the seed: %w", err)
	}
	rejected, err := db.Reject(ctx, seed.Rejected())
	if err != nil {
		return fmt.Errorf("marking rejected puzzles: %w", err)
	}
	log.Info("puzzles", "in_seed", len(puzzles), "added", added, "rejected", rejected)

	mq, err := broker.Dial(cfg.RabbitURL)
	if err != nil {
		return err
	}
	defer mq.Close()
	// Bound before anything else: a user.deleted published meanwhile is kept for the consumer.
	if err := mq.Declare(accounts.Queue, accounts.Event); err != nil {
		return fmt.Errorf("rabbitmq: %w", err)
	}
	verifier, err := auth.NewVerifier(ctx, cfg.JWKSURL, cfg.Issuer)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var running sync.WaitGroup
	running.Add(1)
	go func() {
		defer running.Done()
		(&outbox.Relay{Store: db, Pub: mq, Log: log, Every: 500 * time.Millisecond}).Run(ctx)
	}()
	errc := make(chan error, 2)
	running.Add(1)
	go func() {
		defer running.Done()
		gone := &accounts.Handler{Store: db, Log: log}
		errc <- fmt.Errorf("user.deleted consumer: %w", mq.Consume(ctx, accounts.Queue, accounts.Event, 10, gone.Handle))
	}()

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           app.New(app.Options{Service: cfg.ServiceName, Store: db, Broker: mq, Verifier: verifier, Log: log}),
		ReadHeaderTimeout: 5 * time.Second,
		BaseContext:       func(net.Listener) context.Context { return ctx },
	}
	go func() { errc <- srv.ListenAndServe() }()
	log.Info("listening", "port", cfg.Port)

	var runErr error
	select {
	case err := <-errc:
		if !errors.Is(err, http.ErrServerClosed) {
			runErr = err
		}
	case <-ctx.Done():
		log.Info("shutting down")
	}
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
		port = "8086"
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
