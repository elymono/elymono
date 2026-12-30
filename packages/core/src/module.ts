// ============================================================
// Application Module — business unit definition
// ============================================================

import type { AnyElysia } from 'elysia'
import type { ProviderDef } from './provider.js'
import type { AddModules } from './registry.js'
import type { Spec } from '@inferdi/inferdi'
import type { ModuleEvents } from './events.js'

/**
 * An Application Module is a self-contained business unit that bundles:
 * - Providers (services registered in DI)
 * - Routes (Elysia plugin)
 * - Lifecycle hooks (init/close)
 * - Dependencies on other modules (imports)
 *
 * This is NOT an InferDI Module. It is an application-level abstraction
 * translated into InferDI registrations + Elysia plugins during app init.
 */
export interface AppModule<Providers extends readonly ProviderDef[] = readonly ProviderDef[]> {
  /** Unique module name */
  name: string

  /** Modules this module depends on (loaded first) */
  imports?: AppModule[]

  /**
   * Service providers to register in the DI container.
   * The tuple shape is preserved so `RegistryOf` can derive a typed registry
   * without widening keys or value types.
   */
  providers?: Providers

  /**
   * Returns an Elysia instance (plugin) with this module's routes.
   * Called during app initialization after all providers are registered.
   */
  routes?: () => AnyElysia

  /**
   * Event declarations for this module. `publishes` registers payload
   * schemas; `subscribes` registers handlers (usually created via a factory
   * function that receives its dependencies from InferDI).
   */
  events?: ModuleEvents

  /** Called after all providers are registered, before server starts */
  onInit?: () => void | Promise<void>

  /** Called during app shutdown, before root container disposal */
  onClose?: () => void | Promise<void>
}

/** Config provider entry always present in an application's registry. */
export type ConfigProviderEntry = Spec<
  { readonly server?: { readonly port?: number; readonly host?: string }; readonly [key: string]: unknown },
  'singleton'
>

/**
 * The type-level Provider Registry for a module list: the built-in
 * `app.config` provider plus every provider declared by the modules, keyed by
 * each provider's literal key.
 */
export type RegistryOf<Ms extends readonly unknown[]> = AddModules<
  { readonly 'app.config': ConfigProviderEntry },
  Ms
>

/**
 * Define an application module. Pure data descriptor — no side effects.
 * The literal tuple of `providers` is preserved in the returned type.
 */
export function defineModule<const M extends AppModule>(def: M): M {
  return def
}

// ─── Topological Sort ────────────────────────────────────────

/**
 * Sort modules in dependency order (imports first).
 * Detects circular dependencies and duplicate modules.
 */
export function sortModules(modules: readonly AppModule[]): AppModule[] {
  const seen = new Map<string, AppModule>()
  const sorted: AppModule[] = []
  const visiting = new Set<string>()

  function visit(mod: AppModule, path: string[]): void {
    if (seen.has(mod.name)) {
      // Duplicate module — skip silently. The first occurrence wins.
      // This is intentional for diamond dependency patterns.
      return
    }
    if (visiting.has(mod.name)) {
      const cycle = [...path, mod.name].join(' → ')
      throw new Error(`Circular module dependency detected: ${cycle}`)
    }

    visiting.add(mod.name)

    for (const dep of mod.imports ?? []) {
      visit(dep, [...path, mod.name])
    }

    visiting.delete(mod.name)
    seen.set(mod.name, mod)
    sorted.push(mod)
  }

  for (const mod of modules) {
    visit(mod, [])
  }

  return sorted
}
