// Package accounts deletes what games keeps for a user whose account was deleted (user.deleted,
// published by auth-profile): their games, imports, databases and explorer index.
package accounts

import (
	"cmp"
	"context"
	"encoding/json"
	"log/slog"
	"time"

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
	// Forget drops what is kept in memory for the user (their Lichess token); nil: nothing.
	Forget func(uuid.UUID)
	// Wait is the first pause before trying again when the database fails (default a second).
	Wait time.Duration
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
	if h.Forget != nil {
		h.Forget(env.Data.UserID)
	}
	// An erase must not be dropped: a database that is down is waited for, however long, rather
	// than the message going to the dead letters after the broker's few retries.
	wait := cmp.Or(h.Wait, time.Second)
	for {
		n, err := h.Store.DeleteUser(ctx, env.Data.UserID)
		if err == nil {
			h.Log.InfoContext(ctx, "user deleted", "user_id", env.Data.UserID, "games", n)
			return nil
		}
		h.Log.WarnContext(ctx, "deleting a user failed, trying again", "user_id", env.Data.UserID, "error", err)
		select {
		case <-ctx.Done():
			return ctx.Err() // shutting down: the message goes back to the queue
		case <-time.After(wait):
		}
		wait = min(2*wait, time.Minute)
	}
}
