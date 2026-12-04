package outbox_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"
	"github.com/testcontainers/testcontainers-go"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"
	tcrabbit "github.com/testcontainers/testcontainers-go/modules/rabbitmq"

	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/broker"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/outbox"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/store"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/internal/testdata"
	"github.com/aminammar1/royale-gambit-ultimate/services/puzzles/seed"
)

var (
	db      *store.Store
	amqpURL string
)

func TestMain(m *testing.M) { os.Exit(run(m)) }

func run(m *testing.M) int {
	ctx := context.Background()
	pg, err := tcpostgres.Run(ctx, "postgres:19.0-trixie", tcpostgres.WithDatabase("puzzles"),
		tcpostgres.WithUsername("puzzles"), tcpostgres.WithPassword("puzzles"), tcpostgres.BasicWaitStrategies())
	if err != nil {
		fmt.Println("postgres:", err)
		return 1
	}
	defer func() { _ = testcontainers.TerminateContainer(pg) }()
	mq, err := tcrabbit.Run(ctx, "rabbitmq:4.4.1-management-alpine")
	if err != nil {
		fmt.Println("rabbitmq:", err)
		return 1
	}
	defer func() { _ = testcontainers.TerminateContainer(mq) }()
	amqpURL, _ = mq.AmqpURL(ctx)
	url, _ := pg.ConnectionString(ctx, "sslmode=disable")
	if err := store.Migrate(url); err != nil {
		fmt.Println(err)
		return 1
	}
	if db, err = store.Open(ctx, url); err != nil {
		fmt.Println(err)
		return 1
	}
	defer db.Close()
	ps, err := seed.Read(testdata.Sample)
	if err != nil {
		fmt.Println(err)
		return 1
	}
	if _, err := db.Load(ctx, testdata.Sample, ps); err != nil {
		fmt.Println(err)
		return 1
	}
	return m.Run()
}

// An attempt's event reaches rg.events under its type, with the event id as message id, and is
// then marked published so the next round sends nothing.
func TestRelayPublishesAttemptsThenMarksThem(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	b, err := broker.Dial(amqpURL)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()

	// A listener of our own on the exchange, as a consumer service would bind.
	conn, err := amqp.Dial(amqpURL)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	ch, err := conn.Channel()
	if err != nil {
		t.Fatal(err)
	}
	q, err := ch.QueueDeclare("", false, true, true, false, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := ch.QueueBind(q.Name, "puzzle.attempted", broker.Exchange, false, nil); err != nil {
		t.Fatal(err)
	}
	got, err := ch.Consume(q.Name, "", true, true, false, false, nil)
	if err != nil {
		t.Fatal(err)
	}

	p, err := db.Get(ctx, "smp02")
	if err != nil {
		t.Fatal(err)
	}
	user := uuid.Must(uuid.NewV7())
	if _, err := db.Attempt(ctx, user, p, store.Try{Moves: []string{"e1e8"}}); err != nil {
		t.Fatal(err)
	}

	relay := &outbox.Relay{Store: db, Pub: b, Log: slog.New(slog.NewTextHandler(io.Discard, nil)), Every: time.Second}
	n, err := relay.Once(ctx)
	if err != nil || n != 1 {
		t.Fatalf("relayed %d, %v", n, err)
	}
	select {
	case d := <-got:
		var env struct {
			ID   string `json:"id"`
			Type string `json:"type"`
			Data struct {
				UserID   string `json:"user_id"`
				PuzzleID string `json:"puzzle_id"`
				Correct  bool   `json:"correct"`
			} `json:"data"`
		}
		if err := json.Unmarshal(d.Body, &env); err != nil {
			t.Fatal(err)
		}
		if d.MessageId != env.ID || env.Type != "puzzle.attempted" || env.Data.UserID != user.String() ||
			env.Data.PuzzleID != "smp02" || !env.Data.Correct {
			t.Fatalf("message %s, envelope %+v", d.MessageId, env)
		}
	case <-ctx.Done():
		t.Fatal("no event on rg.events")
	}
	if left, err := db.Unpublished(ctx, 10); err != nil || len(left) != 0 {
		t.Fatalf("still unpublished: %d, %v", len(left), err)
	}
	if n, err := relay.Once(ctx); err != nil || n != 0 {
		t.Fatalf("second round relayed %d, %v", n, err)
	}
}

// Readiness asks the broker: a closed connection is not ready.
func TestPingFailsOnceClosed(t *testing.T) {
	b, err := broker.Dial(amqpURL)
	if err != nil {
		t.Fatal(err)
	}
	if err := b.Ping(); err != nil {
		t.Fatalf("open: %v", err)
	}
	b.Close()
	if err := b.Ping(); err == nil {
		t.Fatal("closed connection still pings")
	}
}
