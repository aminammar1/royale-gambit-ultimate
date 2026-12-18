// Package accounts deletes what games keeps for a user whose account was deleted (user.deleted,
// published by auth-profile): their games, imports, databases and explorer index.
package accounts

import (
	"context"
	"encoding/json"
	"log/slog"

	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/broker"
)

// Queue and Event: games' own queue of auth-profile's user.deleted.
const (
	Queue = "games.user-deleted"
	Event = "user.deleted"
)

// Deleter deletes a user's data (store.Store); deleting again deletes nothing.
type Deleter interface {
	DeleteUser(ctx context.Context, user uuid.UUID) (int, error)
}

// Handler consumes user.deleted.
type Handler struct {
	Store Deleter
	Log   *slog.Logger
}

// Handle deletes one user's data; a message that is not a user.deleted is dead-lettered.
func (h *Handler) Handle(ctx context.Context, d amqp.Delivery) error {
	var env struct {
		Type string `json:"type"`
		Data struct {
			UserID uuid.UUID `json:"user_id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(d.Body, &env); err != nil || env.Type != Event || env.Data.UserID == uuid.Nil {
		h.Log.WarnContext(ctx, "not a user.deleted", "message_id", d.MessageId)
		return broker.ErrPermanent
	}
	n, err := h.Store.DeleteUser(ctx, env.Data.UserID)
	if err != nil {
		return err
	}
	h.Log.InfoContext(ctx, "user deleted", "user_id", env.Data.UserID, "games", n)
	return nil
}
