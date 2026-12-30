# Elymono Module Architecture (landed)

## Boundaries

- Elysia: HTTP, routing, request lifecycle, WebSocket.
- Elymono Core: Application, Module, Provider, config, lifecycle, Event System.
- InferDI: DI engine (internal to Core).
- Worker: background task execution (stage 2).
- CLI/Gen: dev-time discovery and codegen.

## Module

`defineModule({ name, imports?, providers?, routes?, events?, onInit?, onClose? })`.
No `setup(ctx)`. `routes` returns an Elysia plugin (Core assembles).

## Contract

`@elymono/schema` is a TypeBox schema toolkit (`Type`, `defineContract`,
`ContractInputs`, ...). No route DSL; routes use Elysia native API.

## Provider

`defineProvider` keeps literal key/value/deps/async types; `defineApp` validates
registry at compile time (missing deps, duplicate keys, unlisted modules).

## Event System (MVP + Outbox)

`EventBus` (in-memory): `registerSchema`, `on`, `emit` (validates payload),
per-subscriber failure isolation. `ModuleEvents`: `publishes` (event->schema),
`subscribes` (handler or factory+deps). Adapter boundary allows swapping to a
persistent implementation later. `Outbox` interface + `InMemoryOutbox` provide
transactional delivery boundary.

## Lifecycle

Created -> Initializing -> Ready -> Stopping -> Stopped (Failed). Init:
config -> sort modules -> container (config + event bus + providers) -> Elysia
adapter -> routes -> event wiring -> onInit. Shutdown: stop worker -> close
consumers -> release providers -> close app.
