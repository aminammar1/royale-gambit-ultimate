// Package reviews files the review service's reviews on the games they name (review.completed),
// so the Library shows each reviewed game's accuracies.
package reviews

import (
	"context"
	"encoding/json"
	"log/slog"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/broker"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

// Queue and Event: games' own queue of the review service's review.completed.
const (
	Queue = "games.review-completed"
	Event = "review.completed"
)

// Filer files a review on an owner's game (store.Store).
type Filer interface {
	SetReview(ctx context.Context, event, owner, game uuid.UUID, r store.Review) (bool, error)
}

// Handler consumes review.completed. Each event is filed once (its id kept with the change); a
// review naming no game is not the Library's.
type Handler struct {
	Store Filer
	Log   *slog.Logger
}

type side struct {
	Accuracy *float64 `json:"accuracy"`
}

// Handle files one event; a message that is not a review.completed is dead-lettered.
func (h *Handler) Handle(ctx context.Context, d amqp.Delivery) error {
	var env struct {
		ID   uuid.UUID `json:"id"`
		Type string    `json:"type"`
		Data struct {
			ReviewID uuid.UUID  `json:"review_id"`
			UserID   uuid.UUID  `json:"user_id"`
			GameID   *uuid.UUID `json:"game_id"`
			White    side       `json:"white"`
			Black    side       `json:"black"`
		} `json:"data"`
	}
	if err := json.Unmarshal(d.Body, &env); err != nil || env.Type != Event || env.ID == uuid.Nil ||
		env.Data.ReviewID == uuid.Nil || env.Data.UserID == uuid.Nil {
		h.Log.WarnContext(ctx, "not a review.completed", "message_id", d.MessageId)
		return broker.ErrPermanent
	}
	if env.Data.GameID == nil {
		return nil
	}
	filed, err := h.Store.SetReview(ctx, env.ID, env.Data.UserID, *env.Data.GameID, store.Review{
		ID: env.Data.ReviewID, WhiteAccuracy: env.Data.White.Accuracy, BlackAccuracy: env.Data.Black.Accuracy,
	})
	if err != nil {
		return err
	}
	if !filed {
		h.Log.InfoContext(ctx, "review filed already, or of a game not here", "review_id", env.Data.ReviewID)
	}
	return nil
}
