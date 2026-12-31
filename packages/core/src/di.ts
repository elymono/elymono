// ============================================================
// DI scope binding — typed `ctx.di` for module routes
// ============================================================
//
// InferDI's Elysia plugin exposes the request scope at `ctx.di.scope`. Its
// static type is inferred from the container it was created with, and Core
// builds that container from module data at start-up, so the plugin alone
// cannot tell a module's routes which services exist.
//
// Elysia's rule for that situation is that an independently defined plugin
// declares its own dependencies with `.use()`. `diScope()` is that
// declaration: a type-only plugin carrying the services a module resolves.
// It registers nothing at runtime — the real scope comes from the
// application-wide InferDI plugin — so routes write `ctx.di.scope.get(key)`
// and get the declared service type back.

import { Elysia, type DefaultEphemeral, type DefaultMetadata, type DefaultSingleton } from 'elysia'

/** A request scope restricted to the services a module declares. */
export interface DiScope<Services extends Readonly<Record<string, unknown>>> {
  /** Resolve a synchronously registered service. */
  get<K extends keyof Services & string>(key: K): Services[K]
  /** Resolve a service that may be registered with an async factory. */
  getAsync<K extends keyof Services & string>(key: K): Promise<Services[K]>
}

type DiDerive<Services extends Readonly<Record<string, unknown>>> = {
  readonly di: { readonly scope: DiScope<Services> }
}

/** An Elysia plugin whose routes see `ctx.di.scope` typed as `Services`. */
export type DiPlugin<Services extends Readonly<Record<string, unknown>>> = Elysia<
  '',
  'local',
  DefaultSingleton,
  { typebox: {}; error: [] },
  DefaultMetadata,
  {},
  Omit<DefaultEphemeral, 'derive'> & { derive: DiDerive<Services> }
>

/**
 * Declare the services a module's routes resolve, keyed by provider key:
 *
 *   new Elysia({ name: 'tenancy' })
 *     .use(diScope<{ [TENANCY_SERVICE_KEY]: TenancyService }>())
 *     .get('/orgs', async ({ di }) => di.scope.get(TENANCY_SERVICE_KEY).list())
 */
export function diScope<Services extends Readonly<Record<string, unknown>>>(): DiPlugin<Services> {
  return new Elysia({ name: 'elymono-di-scope' }) as unknown as DiPlugin<Services>
}
