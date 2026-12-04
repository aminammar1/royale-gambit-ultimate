// Package broker publishes events to RabbitMQ's rg.events topic exchange (ADR-11), each waiting
// for the broker's confirm. This service consumes nothing.
package broker

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

const (
	// Exchange carries every event; the routing key is its type.
	Exchange = "rg.events"
	// DeadLetters receives what failed too often.
	DeadLetters = "rg.dlx"
)

// Broker is one connection, with a confirmed channel for publishing.
type Broker struct {
	conn *amqp.Connection
	mu   sync.Mutex
	pub  *amqp.Channel
}

// Dial connects and declares the two exchanges (idempotent: compose also defines them).
func Dial(url string) (*Broker, error) {
	conn, err := amqp.Dial(url)
	if err != nil {
		return nil, fmt.Errorf("RABBITMQ_URL: %w", err)
	}
	ch, err := conn.Channel()
	if err != nil {
		_ = conn.Close()
		return nil, err
	}
	for _, name := range []string{Exchange, DeadLetters} {
		if err := ch.ExchangeDeclare(name, "topic", true, false, false, false, nil); err != nil {
			_ = conn.Close()
			return nil, err
		}
	}
	if err := ch.Confirm(false); err != nil {
		_ = conn.Close()
		return nil, err
	}
	return &Broker{conn: conn, pub: ch}, nil
}

// Close ends the connection.
func (b *Broker) Close() { _ = b.conn.Close() }

// Ping reports whether the connection is up.
func (b *Broker) Ping() error {
	if b.conn.IsClosed() {
		return errors.New("rabbitmq connection closed")
	}
	return nil
}

// Publish sends body under routingKey and waits for the broker to confirm it.
func (b *Broker) Publish(ctx context.Context, routingKey, messageID string, body []byte) error {
	return b.send(ctx, Exchange, routingKey, amqp.Publishing{
		ContentType:  "application/json",
		DeliveryMode: amqp.Persistent,
		MessageId:    messageID,
		Timestamp:    time.Now(),
		Body:         body,
	})
}

func (b *Broker) send(ctx context.Context, exchange, key string, msg amqp.Publishing) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	conf, err := b.pub.PublishWithDeferredConfirmWithContext(ctx, exchange, key, true, false, msg)
	if err != nil {
		return err
	}
	ok, err := conf.WaitContext(ctx)
	if err != nil {
		return err
	}
	if !ok {
		return errors.New("the broker refused the event")
	}
	return nil
}
