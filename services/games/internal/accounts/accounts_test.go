package accounts_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/accounts"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/broker"
)

type fake struct {
	got []uuid.UUID
	err error
	// failures: how many calls fail before one works (with err).
	failures int
}

func (f *fake) fail() error {
	if f.failures > 0 {
		f.failures--
		return f.err
	}
	return nil
}

func (f *fake) DeleteUser(_ context.Context, user uuid.UUID) (int, error) {
	f.got = append(f.got, user)
	return 0, f.fail()
}

func TestUserDeleted(t *testing.T) {
	f := &fake{}
	h := &accounts.Handler{Store: f, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	ctx := context.Background()
	user := uuid.MustParse("0199e8a0-0000-7000-8000-000000000003")
	good := `{"id":"0199e8a0-0000-7000-8000-000000000001","type":"user.deleted","occurred_at":"2026-12-18T10:00:00Z",
		"trace_id":"00000000000000000000000000000000","data":{"user_id":"` + user.String() + `","deleted_at":"2026-12-18T10:00:00Z"}}`
	if err := h.Handle(ctx, amqp.Delivery{Body: []byte(good)}); err != nil || len(f.got) != 1 || f.got[0] != user {
		t.Fatalf("handled %v, deleted %v", err, f.got)
	}
	for _, bad := range []string{`not json`, `{"type":"review.completed","data":{"user_id":"` + user.String() + `"}}`, `{"type":"user.deleted","data":{}}`} {
		if err := h.Handle(ctx, amqp.Delivery{Body: []byte(bad)}); !errors.Is(err, broker.ErrPermanent) {
			t.Fatalf("%s: %v, want ErrPermanent", bad, err)
		}
	}
	// The store failing: tried again until it works, however often it fails.
	f.err, f.failures, f.got = errors.New("database down"), 3, nil
	h.Wait = time.Millisecond
	if err := h.Handle(ctx, amqp.Delivery{Body: []byte(good)}); err != nil || len(f.got) != 4 {
		t.Fatalf("after three failures: %v, %d tries", err, len(f.got))
	}
	// Still failing at shutdown: back to the queue, never to the dead letters.
	f.failures = 1 << 30
	stop, cancel := context.WithTimeout(ctx, 20*time.Millisecond)
	defer cancel()
	if err := h.Handle(stop, amqp.Delivery{Body: []byte(good)}); err == nil || errors.Is(err, broker.ErrPermanent) {
		t.Fatalf("a store failing at shutdown: %v", err)
	}
}
