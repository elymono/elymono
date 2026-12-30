// ============================================================
// Provider Registry — type-level bookkeeping of module providers
// ============================================================
//
// The registry is a pure type. Each `ProviderDef` contributes one InferDI-shaped
// entry `{ type, async, lifetime }` (+ a phantom `__deps`). `RegistryOf<Modules>`
// folds every module's `providers` tuple into one map; `RegistryMismatch` then
// reports missing dependencies, duplicate keys and unlisted imported modules.
// InferDI remains the runtime engine — nothing here exists at runtime.

import type { AsyncSpec, Lifetime, Spec } from '@inferdi/inferdi'

/** One entry inside a registry map. Mirrors InferDI's Spec/AsyncSpec shape. */
export type RegistryEntry = Spec<unknown, Lifetime> | AsyncSpec<unknown, Lifetime>

/** Any provider map: key -> Spec/AsyncSpec entry. */
export type ProviderRegistry = Record<string, RegistryEntry>

/** Registration key carried by a ProviderDef. */
export type ProviderKeyOf<P> = P extends { readonly key: infer K extends string } ? K : never

/** Value type produced by a ProviderDef (from its phantom `__value`). */
export type ProviderValueOf<P> = P extends { readonly __value?: infer V } ? V : never

/** Whether a ProviderDef resolves asynchronously (`__async === true`). */
export type ProviderIsAsync<P> = P extends { readonly __async?: infer A }
  ? A extends true ? true : false
  : false

/** Effective lifetime of a ProviderDef (`__lifetime`, default singleton). */
export type ProviderLifetimeOf<P> = P extends { readonly __lifetime?: infer L }
  ? L extends Lifetime ? L : 'singleton'
  : 'singleton'

/** The InferDI-compatible registry entry for one provider.
 *  Carries a phantom `__deps` so dependency validation can read the provider's
 *  declared deps back out of the merged registry. */
export type ProviderEntryOf<P> = (ProviderIsAsync<P> extends true
  ? AsyncSpec<ProviderValueOf<P>, ProviderLifetimeOf<P>>
  : Spec<ProviderValueOf<P>, ProviderLifetimeOf<P>>) & DepsMarker<ProviderDepsOf<P>>

/** Phantom deps marker. Omitted when the provider declares no concrete deps,
 *  so `string`-widened defaults never leak into `RegistryMissingDeps`. */
type DepsMarker<D> = [D] extends [never]
  ? unknown
  : string extends D
    ? unknown
    : { readonly __deps?: D }

/** Adds one provider to a registry map. */
export type AddProvider<R extends ProviderRegistry, P> = R & {
  readonly [K in ProviderKeyOf<P>]: ProviderEntryOf<P>
}

/** Adds a tuple of providers to a registry map. */
export type AddProviders<R extends ProviderRegistry, Ps extends readonly unknown[]> = Ps extends readonly [infer H, ...infer T]
  ? AddProviders<AddProvider<R, H>, T>
  : R

/** Providers tuple declared by a module, or empty. */
export type ProvidersOf<M> = M extends { readonly providers: infer Ps extends readonly unknown[] } ? Ps : readonly []

/** Adds every provider of a tuple of modules to a registry map. */
export type AddModules<R extends ProviderRegistry, Ms extends readonly unknown[]> = Ms extends readonly [infer H, ...infer T]
  ? AddModules<AddProviders<R, ProvidersOf<H>>, T>
  : R

/** All keys in a registry. */
export type RegistryKeys<R extends ProviderRegistry> = keyof R & string

/** Keys whose provider resolves synchronously (usable with `get`). */
export type SyncRegistryKeys<R extends ProviderRegistry> = {
  [K in keyof R]: R[K]['async'] extends true ? never : K
}[keyof R] & string

/** Value type at a key. Unknown keys evaluate to `never`. */
export type RegistryValueAt<R extends ProviderRegistry, K extends string> = K extends keyof R
  ? R[K]['type']
  : never

/** Dependency keys declared by a provider (`D` of its ProviderDef). */
export type ProviderDepsOf<P> = P extends { readonly deps?: readonly (infer D)[] } ? Extract<D, string> : never

/** Dependency keys recorded on a registry entry (via the phantom `__deps`). */
export type RegistryEntryDeps<E> = E extends { readonly __deps?: infer D } ? Extract<D, string> : never

/** Deps declared by a provider that the registry does not contain. */
export type MissingDeps<R extends ProviderRegistry, P> = Exclude<ProviderDepsOf<P>, keyof R>

/**
 * Compile-time registry validation performed by `defineApp`:
 * - deps that no module (or `app.config`) declares → `MissingDeps`
 * - keys declared by more than one provider → `DuplicateKeys`
 * - imported modules whose providers were not explicitly listed in
 *   `defineApp({ modules })` → `IndirectModules`
 */
export type RegistryMismatch<Ms extends readonly unknown[], R extends ProviderRegistry> = {
  readonly dependencies: RegistryMissingDeps<R>
  readonly duplicateKeys: RegistryDuplicateKeys<Ms>
  readonly indirectModules: RegistryIndirectModules<Ms>
} extends infer D
  ? [D[keyof D]] extends [never]
    ? never
    : {
        [K in keyof D as [D[K]] extends [never] ? never : K]: D[K]
      }
  : never

/** Deps that no application-level provider declares (resolved across all modules, order-independent). */
export type RegistryMissingDeps<R extends ProviderRegistry> = {
  [K in keyof R]: Exclude<RegistryEntryDeps<R[K]>, keyof R>
}[keyof R] extends infer U ? (U extends string ? U : never) : never

/** Keys that appear in more than one provider of a tuple. Keys are compared as
 *  their literal string type; a provider with a widened `string` key is not counted. */
export type DuplicateProviderKeys<Ps extends readonly unknown[], Seen extends string = never> = Ps extends readonly [infer H, ...infer T]
  ? (ProviderKeyOf<H> extends infer K extends string
      ? string extends K
        ? DuplicateProviderKeys<T, Seen>
        : K extends Seen
          ? K | DuplicateProviderKeys<T, Seen>
          : DuplicateProviderKeys<T, Seen | K>
      : never)
  : never

/** Keys declared more than once across the modules passed to `defineApp`. */
export type RegistryDuplicateKeys<Ms extends readonly unknown[]> = Ms extends readonly []
  ? never
  : DuplicateProviderKeys<ProvidersOfAll<Ms>>

type ProvidersOfAll<Ms extends readonly unknown[]> = Ms extends readonly [infer H, ...infer T]
  ? readonly [...ProvidersOf<H>, ...ProvidersOfAll<T>]
  : readonly []

/** Imported modules (via `imports`) that are not part of the explicit `modules` tuple. */
export type RegistryIndirectModules<Ms extends readonly unknown[]> = Ms extends readonly []
  ? never
  : IndirectOfList<Ms, Ms>

type IndirectOfList<Ms extends readonly unknown[], All extends readonly unknown[]> = Ms extends readonly [infer H, ...infer T]
  ? (H extends { readonly imports?: readonly (infer I)[] }
      ? Exclude<ImportedWithProviders<I>, NameOf<All[number]>>
      : never)
    | IndirectOfList<T, All>
  : never

/** Name of an imported module if it declares providers, else never. */
type ImportedWithProviders<I> = I extends { readonly name: infer N extends string; readonly providers: readonly [unknown, ...unknown[]] } ? N : never

type AppModuleLike_withProviders = { readonly name: string; readonly providers: readonly [unknown, ...unknown[]] }
type NameOf<M> = M extends { readonly name: infer N extends string } ? (M extends AppModuleLike_withProviders ? N : never) : never
