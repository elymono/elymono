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
`ContractInputs`, `Static`, ...). No route DSL; routes use Elysia native API.

A module's shared request/response schemas live in a top-level `contract/`
folder (`modules/<id>/contract/`), next to `server/` and `web/`, so the web
client and the server validate from the same source:

```text
modules/<id>/
├── contract/   TypeBox schemas + derived types (imported as `@module/contract/...`)
├── server/     service, providers, routes
└── web/        pages, components, API client
```

Routes declare every request part and response in the route options object
(Elysia pattern), never hand-written handler types:

```ts
new Elysia({ name: 'tenancy' })
  .use(diScope<TenancyServices>())
  .post('/api/tenancy/orgs', {
    body: CreateOrgBodySchema,
    response: { 200: OrgResponseSchema },
  }, async ({ di, body, status }) => { ... })
```

- `diScope<Services>()` (from `@elymono/core`) is a **type-only** plugin: it
  declares the DI scope's services so `ctx.di.scope.get(key)` is fully typed
  inside handlers. Every standalone module Elysia instance must `.use()` it
  and its other dependencies (`createAuthPlugin`, etc.) because instances do
  not inherit the host app's context.
- `@elymono/schema` re-exports `Static` from `typebox` (`import { Type, type Static } from '@elymono/schema'`).

### Error handling

Errors use Elysia's built-in error model, not module-specific `ErrorSchema`
entries in the response map:

- **Expected rejection** → `return status(401, { error: 'Unauthorized' })`.
  A returned `status()` is an ordinary response (numeric status code), never
  enters `onError`, and needs no `'401'` key in the `response` map.
- **Thrown errors** → `throw` them; Elysia's error hook catches them.
  Built-in classes cover the common cases: `NotFound` (no route),
  `ParseError` (bad body syntax), `ValidationError` (schema check failed),
  `InternalServerError`, `InvalidCookie`.
- **Module-level handling** →
  `.onError(ValidationError, ({ status }) => status(400, { error: 'Invalid request' }))`
  and a catch-all `.onError(({ error, status }) => ...)` for unexpected
  failures (`instanceof InternalServerError`, etc.).
- **Custom errors** → `class X extends HTTPError.id('TENANCY_NOT_FOUND', 404)`
  or any `Error` implementing the `HTTPError` interface (`type` + `status` +
  optional `headers` / `value()` / `detail`). Elysia builds the response from
  those properties; no `.onError()` registration is needed.

Consequences for module code: the route `response` map holds success schemas
only (`200: ...`), `contract/` does not export an `ErrorSchema`, and handlers
do not define `responses` / `unauthorized` / `forbidden` / `notFound`
constants. `status` is destructured from the handler context and called with
a numeric status code (`status(404, ...)`, not `status('404', ...)`).

`elymono add <module>` copies `contract/` into `apps/web/src/modules/<id>/contract/`
and rewrites the `@module/` import prefix in copied web helpers to relative
paths (`packages/cli/src/utils/routes.ts`).

## Provider

`defineProvider` keeps literal key/value/deps/async types; `defineApp` validates
registry at compile time (missing deps, duplicate keys, unlisted modules).

Handlers resolve services from `ctx.di.scope`: `di.scope.get(key)` for sync
providers, `di.scope.getAsync(key)` for async factories. The type plugin
`diScope<Services>()` tightens the key → value mapping per module.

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
