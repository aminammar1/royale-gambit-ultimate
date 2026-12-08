"""RabbitMQ (ADR-11), as the games service uses it: events on the rg.events topic exchange, each
published with the broker's confirm; a consumer's failed message tried three more times, then
dead-lettered to rg.dlx. The retries are counted in an x-retries header (RabbitMQ does not count a
requeued nack against a queue's delivery limit)."""

import asyncio
import json
import logging
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

import aio_pika
from aio_pika.abc import AbstractIncomingMessage, AbstractRobustConnection
from opentelemetry import trace
from opentelemetry.context import Context
from sqlalchemy.ext.asyncio import AsyncEngine

from service import store

EXCHANGE = "rg.events"
DEAD_LETTERS = "rg.dlx"
MAX_RETRIES = 3
RETRY_HEADER = "x-retries"
BACKOFF_S = 0.5

log = logging.getLogger("service")
tracer = trace.get_tracer("service.broker")


def parent(trace_id: object) -> Context | None:
    """The context of the trace an event was written in, from the envelope's `trace_id`."""
    try:
        tid = int(str(trace_id), 16)
    except ValueError:
        return None
    if not 0 < tid < 1 << 128:
        return None
    span = trace.SpanContext(
        tid,
        uuid.uuid4().int & ((1 << 64) - 1) or 1,
        is_remote=True,
        trace_flags=trace.TraceFlags(trace.TraceFlags.SAMPLED),
    )
    return trace.set_span_in_context(trace.NonRecordingSpan(span))


# A handler gets the event's data and how many times it was tried before.
type Handler = Callable[[dict[str, Any], int], Awaitable[None]]


class Broker:
    def __init__(self, connection: AbstractRobustConnection) -> None:
        self.connection = connection

    @classmethod
    async def connect(cls, url: str) -> Broker:
        connection = await aio_pika.connect_robust(url)
        broker = cls(connection)
        async with connection.channel() as channel:
            for name in (EXCHANGE, DEAD_LETTERS):
                await channel.declare_exchange(name, aio_pika.ExchangeType.TOPIC, durable=True)
        broker.publisher = await connection.channel(publisher_confirms=True)
        broker.exchange = await broker.publisher.get_exchange(EXCHANGE)
        return broker

    publisher: aio_pika.abc.AbstractChannel
    exchange: aio_pika.abc.AbstractExchange

    async def close(self) -> None:
        await self.connection.close()

    def ok(self) -> bool:
        return not self.connection.is_closed

    async def publish(self, routing_key: str, message_id: str, body: bytes) -> None:
        """Returns once the broker confirmed the event."""
        await self.exchange.publish(
            aio_pika.Message(
                body,
                content_type="application/json",
                delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                message_id=message_id,
            ),
            routing_key=routing_key,
        )

    async def declare(self, queue: str, routing_key: str) -> None:
        """A quorum queue bound to routing_key, and its dead letters, <queue>.dead."""
        async with self.connection.channel() as channel:
            dead = await channel.declare_queue(
                queue + ".dead", durable=True, arguments={"x-queue-type": "quorum"}
            )
            await dead.bind(DEAD_LETTERS, routing_key)
            q = await channel.declare_queue(
                queue,
                durable=True,
                arguments={
                    "x-queue-type": "quorum",
                    "x-dead-letter-exchange": DEAD_LETTERS,
                    "x-dead-letter-routing-key": routing_key,
                },
            )
            await q.bind(EXCHANGE, routing_key)

    async def consume(self, queue: str, routing_key: str, prefetch: int, handle: Handler) -> None:
        """Handles messages until cancelled; up to `prefetch` at once."""
        await self.declare(queue, routing_key)
        channel = await self.connection.channel()
        await channel.set_qos(prefetch_count=prefetch)
        q = await channel.get_queue(queue)

        async def on_message(message: AbstractIncomingMessage) -> None:
            header = message.headers.get(RETRY_HEADER)
            tries = header if isinstance(header, int) else 0
            try:
                envelope = json.loads(message.body)
            except ValueError:
                log.exception("event unreadable", extra={"fields": {"queue": queue}})
                await message.nack(requeue=False)
                return
            # The job's logs, its calls to analysis and the events it writes keep the event's trace.
            with tracer.start_as_current_span(
                f"consume {queue}", context=parent(envelope.get("trace_id"))
            ):
                try:
                    await handle(envelope["data"], tries)
                except Exception:
                    log.exception(
                        "event failed", extra={"fields": {"queue": queue, "tries": tries}}
                    )
                    await self._retry(channel, queue, message, tries)
                    return
            await message.ack()

        await q.consume(on_message)
        await asyncio.Future()  # until cancelled

    async def _retry(
        self,
        channel: aio_pika.abc.AbstractChannel,
        queue: str,
        message: AbstractIncomingMessage,
        tries: int,
    ) -> None:
        if tries >= MAX_RETRIES:
            await message.nack(requeue=False)  # to rg.dlx under its routing key
            return
        await asyncio.sleep(BACKOFF_S * (tries + 1))
        try:
            # The default exchange routes by queue name: only this queue sees the retry.
            await channel.default_exchange.publish(
                aio_pika.Message(
                    message.body,
                    headers={**message.headers, RETRY_HEADER: tries + 1},
                    content_type=message.content_type,
                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
                    message_id=message.message_id,
                ),
                routing_key=queue,
            )
        except Exception:
            await message.nack(requeue=True)
            return
        await message.ack()


async def relay(engine: AsyncEngine, broker: Broker, every_s: float = 0.5) -> None:
    """Publishes the outbox, oldest first, each marked once confirmed. A crash between the two
    publishes an event twice; consumers are idempotent."""
    while True:
        sent: list[uuid.UUID] = []
        try:
            for event_id, kind, envelope in await store.unpublished(engine, 100):
                await broker.publish(kind, str(event_id), json.dumps(envelope).encode())
                sent.append(event_id)
        except Exception:
            log.warning("outbox relay", exc_info=True)
        if sent:
            await store.mark_published(engine, sent)
        else:
            await asyncio.sleep(every_s)
