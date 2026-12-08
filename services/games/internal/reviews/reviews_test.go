package reviews_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"testing"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/broker"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/reviews"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

type filed struct {
	owner, game uuid.UUID
	review      store.Review
}

type fake struct{ got []filed }

func (f *fake) SetReview(_ context.Context, _, owner, game uuid.UUID, r store.Review) (bool, error) {
	f.got = append(f.got, filed{owner, game, r})
	return true, nil
}

func handler() (*reviews.Handler, *fake) {
	f := &fake{}
	return &reviews.Handler{Store: f, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}, f
}

const event = `{"id":"0199e8a0-0000-7000-8000-000000000001","type":"review.completed","data":{
	"review_id":"0199e8a0-0000-7000-8000-000000000002","user_id":"0199e8a0-0000-7000-8000-000000000003",
	"key":"k","method":"caps-fit-v2","completed_at":"2026-12-08T12:00:00Z",
	"white":{"accuracy":84.4,"game_rating":null,"counts":{}},"black":{"accuracy":null,"game_rating":null,"counts":{}}%s}}`

func TestFilesTheReviewOnTheGameItNames(t *testing.T) {
	h, f := handler()
	body := []byte(fmt.Sprintf(event, `,"game_id":"0199e8a0-0000-7000-8000-000000000004"`))
	if err := h.Handle(context.Background(), amqp.Delivery{Body: body}); err != nil {
		t.Fatal(err)
	}
	if len(f.got) != 1 || f.got[0].game.String() != "0199e8a0-0000-7000-8000-000000000004" ||
		f.got[0].owner.String() != "0199e8a0-0000-7000-8000-000000000003" ||
		*f.got[0].review.WhiteAccuracy != 84.4 || f.got[0].review.BlackAccuracy != nil {
		t.Fatalf("filed %+v", f.got)
	}
}

func TestAReviewNamingNoGameIsLeft(t *testing.T) {
	h, f := handler()
	if err := h.Handle(context.Background(), amqp.Delivery{Body: []byte(fmt.Sprintf(event, ""))}); err != nil {
		t.Fatal(err)
	}
	if len(f.got) != 0 {
		t.Fatalf("filed %+v", f.got)
	}
}

func TestAnythingElseIsDeadLettered(t *testing.T) {
	h, _ := handler()
	for _, body := range []string{`not json`, `{"type":"game.saved","data":{}}`, `{"type":"review.completed","data":{}}`} {
		if err := h.Handle(context.Background(), amqp.Delivery{Body: []byte(body)}); !errors.Is(err, broker.ErrPermanent) {
			t.Fatalf("%s: want ErrPermanent, got %v", body, err)
		}
	}
}
