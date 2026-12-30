// ============================================================
// Event System — module collaboration infrastructure
// ============================================================
//
// Event System is a Core capability. It lets modules publish domain events
// (e.g. `auth.user.created`) and other modules subscribe to them without
// knowing each other's internals.
//
// Design (from docs/design/.../goal.md):
//   - MVP: in-memory EventBus, payload schema validation, independent
//     per-subscriber dispatch, failure isolation.
//   - Later: Worker-backed async consumption, retry, idempotency, persistent
//     queue, Outbox.
// The EventBus interface below is the adapter boundary: swapping the
// in-memory implementation for a persistent one must not change module APIs.

import type { TSchema } from 'typebox'
import { Value } from 'typebox/value'

/** A handler invoked when an event is published. */
export type EventHandler<T = unknown> = (payload: T) => void | Promise<void>

/** Subscription metadata: which module subscribes to which event. */
export interface EventSubscription {
  /** Event name, e.g. `auth.user.created`. */
  readonly event: string
  /** Owning module name (for diagnostics). */
  readonly subscriber: string
  /** Handler factory result or direct handler. */
  readonly handler: EventHandler
}

/** A publish declaration: event name -> payload schema. */
export type EventPublishes = Readonly<Record<string, TSchema>>

/** A subscribe declaration entry. */
export interface EventSubscribeEntry {
  readonly event: string
  readonly handler?: EventHandler
  readonly factory?: (deps: Record<string, unknown>) => EventHandler
  readonly deps?: readonly string[]
}

/** Module-level event declarations. */
export interface ModuleEvents {
  /** Events this module publishes, keyed by event name, value is payload schema. */
  readonly publishes?: EventPublishes
  /** Events this module subscribes to. */
  readonly subscribes?: readonly EventSubscribeEntry[]
}

/**
 * EventBus — the adapter boundary for event dispatch.
 *
 * Implementations (in-memory MVP, persistent production) must honour:
 *   - payload validation against the registered schema on `emit`,
 *   - independent per-subscriber dispatch (one failing subscriber does not
 *     block others),
 *   - best-effort delivery (MVP) / durable delivery (production).
 */
export interface EventBus {
  /** Register a payload schema for an event name. */
  registerSchema(event: string, schema: TSchema): void
  /** Subscribe a handler to an event. Returns an unsubscribe function. */
  on<T = unknown>(event: string, handler: EventHandler<T>): () => void
  /** Publish an event. Validates payload against registered schema (if any). */
  emit<T = unknown>(event: string, payload: T): Promise<void>
  /** Number of registered subscribers for an event (diagnostics). */
  listenerCount(event: string): number
  /** Remove all subscribers (used during shutdown). */
  clear(): void
}

/** Errors thrown by an individual subscriber are collected, not re-thrown. */
export class EventDispatchError extends Error {
  constructor(
    public readonly event: string,
    public readonly errors: readonly Error[],
  ) {
    super(`Event '${event}' had ${errors.length} subscriber failure(s)`)
    this.name = 'EventDispatchError'
  }
}

/** In-memory EventBus implementation (MVP). */
export class InMemoryEventBus implements EventBus {
  private readonly schemas = new Map<string, TSchema>()
  private readonly handlers = new Map<string, Set<EventHandler>>()

  registerSchema(event: string, schema: TSchema): void {
    this.schemas.set(event, schema)
  }

  on<T = unknown>(event: string, handler: EventHandler<T>): () => void {
    let set = this.handlers.get(event)
    if (!set) {
      set = new Set()
      this.handlers.set(event, set)
    }
    set.add(handler as EventHandler)
    return () => {
      set!.delete(handler as EventHandler)
      if (set!.size === 0) this.handlers.delete(event)
    }
  }

  async emit<T = unknown>(event: string, payload: T): Promise<void> {
    const schema = this.schemas.get(event)
    if (schema) {
      const ok = Value.Check(schema, payload)
      if (!ok) {
        const errors = [...Value.Errors(schema, payload)].map((e) => `${(e as { path?: string }).path ?? ''}: ${e.message}`).join('; ')
        throw new Error(`Event '${event}' payload failed schema validation: ${errors}`)
      }
    }

    const subs = this.handlers.get(event)
    if (!subs || subs.size === 0) return

    const failures: Error[] = []
    // Snapshot so a subscriber unsubscribing during dispatch is safe.
    for (const handler of [...subs]) {
      try {
        await handler(payload)
      } catch (err) {
        failures.push(err instanceof Error ? err : new Error(String(err)))
      }
    }
    if (failures.length > 0) {
      throw new EventDispatchError(event, failures)
    }
  }

  listenerCount(event: string): number {
    return this.handlers.get(event)?.size ?? 0
  }

  clear(): void {
    this.handlers.clear()
    this.schemas.clear()
  }
}

/** Provider key under which the EventBus singleton is registered. */
export const EVENT_BUS_KEY = 'event.bus'

/** Create the default (in-memory) EventBus. */
export function createEventBus(): EventBus {
  return new InMemoryEventBus()
}


// ─── Outbox (production-grade delivery) ─────────────────────
//
// The Outbox pattern guarantees that an event is persisted in the same
// transaction as the business write, then delivered asynchronously by a
// relay. The interface below is the boundary: modules depend on `Outbox`,
// never on a concrete store.

export interface OutboxEntry {
  readonly id: string
  readonly event: string
  readonly payload: unknown
  readonly createdAt: number
  readonly attempts: number
}

export interface Outbox {
  /** Persist an entry (called inside the business transaction). */
  enqueue(event: string, payload: unknown): Promise<string>
  /** Fetch pending entries for delivery. */
  pending(limit?: number): Promise<readonly OutboxEntry[]>
  /** Mark an entry as delivered. */
  ack(id: string): Promise<void>
  /** Mark an entry as failed (increments attempts). */
  nack(id: string, error: Error): Promise<void>
}

/** In-memory Outbox implementation (dev/test). */
export class InMemoryOutbox implements Outbox {
  private readonly entries = new Map<string, OutboxEntry>()
  private counter = 0

  async enqueue(event: string, payload: unknown): Promise<string> {
    const id = `out_${++this.counter}`
    this.entries.set(id, { id, event, payload, createdAt: Date.now(), attempts: 0 })
    return id
  }

  async pending(limit = 100): Promise<readonly OutboxEntry[]> {
    return [...this.entries.values()]
      .filter((e) => e.attempts < 10)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, limit)
  }

  async ack(id: string): Promise<void> {
    this.entries.delete(id)
  }

  async nack(id: string, _error: Error): Promise<void> {
    const e = this.entries.get(id)
    if (e) this.entries.set(id, { ...e, attempts: e.attempts + 1 })
  }
}

export const OUTBOX_KEY = 'event.outbox'
export function createOutbox(): Outbox { return new InMemoryOutbox() }
