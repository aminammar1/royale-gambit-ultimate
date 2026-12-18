package accounts_test

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/accounts"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/broker"
)

type fake struct {
	got []uuid.UUID
	err error
}

func (f *fake) DeleteUser(_ context.Context, user uuid.UUID) (int, error) {
	f.got = append(f.got, user)
	return 0, f.err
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
	// The store failing: tried again later, not dropped.
	f.err = errors.New("database down")
	if err := h.Handle(ctx, amqp.Delivery{Body: []byte(good)}); err == nil || errors.Is(err, broker.ErrPermanent) {
		t.Fatalf("a store failure: %v", err)
	}
}
