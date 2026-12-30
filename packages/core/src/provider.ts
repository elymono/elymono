// ============================================================
// Provider Definition — typed descriptor over an InferDI registration
// ============================================================

import type { Lifetime } from '@inferdi/inferdi'

/** Lifetime written in source; omitted scope defaults to singleton at runtime. */
type RuntimeLifetime = 'singleton' | 'scoped' | 'transient'

/**
 * Bivariant function types for provider factories.
 * Interface method shorthand keeps the parameter position bivariant so module
 * authors can write factories with concrete parameter types without `any`.
 *
 * Provider-level type inference is carried by the value returned from
 * `useFactory` / `useAsyncFactory` / `useClass` / `useValue`; see `registry.ts`.
 */
interface BivariantFactory {
  (...args: never[]): unknown
}

interface BivariantAsyncFactory {
  (...args: unknown[]): Promise<unknown>
}

interface BivariantClass {
  new (...args: unknown[]): unknown
}

/**
 * A provider definition: how one service is registered in the DI container.
 *
 * Generic parameters let the compiler keep the service key, value type and
 * dependency keys instead of widening them to `string[]` / `unknown`:
 * - `K` — registration key
 * - `V` — the value the provider produces
 * - `D` — dependency keys
 * - `A` — `true` when the provider is asynchronous (`useAsyncFactory`)
 * - `L` — service lifetime
 */
export interface ProviderDef<
  K extends string = string,
  V = unknown,
  D extends readonly string[] = readonly string[],
  A extends boolean = boolean,
  L extends Lifetime = Lifetime,
> {
  /** The key used to register and resolve this service */
  readonly key: K

  /** Service lifetime. Defaults to 'singleton'. For useValue providers only
   *  'singleton' (or omitted) is allowed. */
  readonly scope?: L

  /** Register a pre-created value (registerValue). Always singleton: setting
   *  `scope` to anything other than `'singleton'` is rejected by defineProvider. */
  readonly useValue?: V

  /**
   * Synchronous factory function (registerFactory).
   * Receives a resolver object with `.get()` — NOT resolved values.
   * When deps are specified, the resolver is narrowed to only those keys.
   */
  readonly useFactory?: BivariantFactory

  /**
   * Async factory function (registerAsyncFactory).
   * Receives resolved dependency values as positional arguments.
   */
  readonly useAsyncFactory?: BivariantAsyncFactory

  /** Class constructor (registerClass) */
  readonly useClass?: BivariantClass

  /** Dependency keys — positional args for async factory/class constructors,
   *  and the allowed lookup set for sync factories. */
  readonly deps?: D

  /** Phantom marker: the lifetime actually inferred for this definition. */
  readonly __lifetime?: L

  /** Phantom marker: whether this provider resolves asynchronously. */
  readonly __async?: A

  /** Phantom marker: the value type this provider produces. */
  readonly __value?: V
}

/** Any provider definition, regardless of its inferred type parameters. */
export type AnyProviderDef = ProviderDef<string, unknown, readonly string[], boolean, Lifetime>

/**
 * Define a provider. Pure data descriptor — no side effects.
 * The actual registration happens during Application initialization.
 *
 * Validates that exactly one of useValue, useFactory, useAsyncFactory,
 * or useClass is set. Throws if zero or more than one are provided.
 *
 * `useValue` registers through InferDI's `registerValue()`, which is always
 * a singleton. Setting `scope` to anything else is rejected rather than
 * silently ignored at runtime.
 */
export function defineProvider<
  const K extends string,
  V,
  D extends readonly string[] = readonly string[],
  L extends RuntimeLifetime = 'scoped' | 'singleton' | 'transient',
>(def: {
  readonly key: K
  readonly scope?: L
  readonly deps?: readonly [...D]
  readonly useValue?: V
  readonly useAsyncFactory: (...args: never[]) => Promise<V>
  readonly useFactory?: never
  readonly useClass?: never
}): ProviderDef<K, V, D, true, L>
export function defineProvider<
  const K extends string,
  V,
  D extends readonly string[] = readonly string[],
  L extends RuntimeLifetime = 'scoped' | 'singleton' | 'transient',
>(def: {
  readonly key: K
  readonly scope?: L
  readonly deps?: readonly [...D]
  readonly useValue?: V
  readonly useFactory?: (...args: never[]) => V
  readonly useAsyncFactory?: never
  readonly useClass?: new (...args: never[]) => V
}): ProviderDef<K, V, D, false, L>
/** Accepts a pre-built `ProviderDef` / `AnyProviderDef` (e.g. returned from a helper). */
export function defineProvider<P extends ProviderDef>(
  def: P,
): P
export function defineProvider(def: {
  readonly key: string
  readonly scope?: RuntimeLifetime
  readonly deps?: readonly string[]
  readonly useValue?: unknown
  readonly useFactory?: (...args: never[]) => unknown
  readonly useAsyncFactory?: (...args: never[]) => Promise<unknown>
  readonly useClass?: new (...args: never[]) => unknown
}): ProviderDef<string, unknown, readonly string[], boolean, RuntimeLifetime> {
  const sources = [
    Object.hasOwn(def, 'useValue'),
    def.useFactory !== undefined,
    def.useAsyncFactory !== undefined,
    def.useClass !== undefined,
  ].filter(Boolean).length

  if (sources === 0) {
    throw new Error(`Provider '${def.key}' must have exactly one of: useValue, useFactory, useAsyncFactory, useClass`)
  }
  if (sources > 1) {
    throw new Error(`Provider '${def.key}' must have exactly one of: useValue, useFactory, useAsyncFactory, useClass (found ${sources})`)
  }

  if (
    Object.hasOwn(def, 'useValue') &&
    def.scope !== undefined &&
    def.scope !== 'singleton'
  ) {
    throw new Error(`Provider '${def.key}': useValue providers only support singleton scope (got '${def.scope}')`)
  }

  return def as unknown as ProviderDef<string, unknown, readonly string[], boolean, RuntimeLifetime>
}
