// ============================================================
// Module installer — resolve → fetch → materialize → deps → stack
// ============================================================

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  DEFAULT_REGISTRY,
  findRegistryModule,
  materializeModule,
  readModuleManifest,
  resolveEntryModuleDir,
  type ModuleManifest,
  type ModuleRegistryEntry,
} from './modules.js'
import { mergeAppDependencies, mergeDependencies } from '../utils/deps.js'
import { installModuleRoutes, installModuleWebSupport } from '../utils/routes.js'
import { readStackFile, writeStackFile, type StackFile } from '../utils/stack.js'

export interface InstallOptions {
  force?: boolean
  /** Don't look up the registry; use only already-materialized module dirs. */
  trustLocal?: boolean
}

export interface InstallResult {
  id: string
  status: 'installed' | 'skipped' | 'missing'
  version?: string
  reason?: string
  manifest?: ModuleManifest
}

function pickRegistry(stack: StackFile): string {
  return stack.registries.default ?? DEFAULT_REGISTRY
}

/** Pick the entry for a module id from a registry, throwing when absent. */
function lookup(registry: string, id: string): ModuleRegistryEntry | undefined {
  try {
    return findRegistryModule(registry, id)
  } catch {
    return undefined
  }
}

/**
 * Install one module into `projectRoot`: materialize its package into
 * `modules/<id>/`, merge its third-party dependencies into the host apps and
 * record it in `elymono.stack.json`.
 */
function installInternal(
  projectRoot: string,
  stack: StackFile,
  id: string,
  options: InstallOptions,
  visiting: Set<string>,
): InstallResult {
  const targetDir = resolve(projectRoot, 'modules', id)
  const already = existsSync(targetDir)

  if (already && !options.force) {
    // Present from a previous install — trust its manifest but still register
    // the module in the stack and merge dependencies.
    const manifest = readModuleManifest(targetDir)
    recordModule(projectRoot, stack, id, manifest.version)
    return { id, status: 'skipped', version: manifest.version, manifest }
  }

  if (visiting.has(id)) {
    throw new Error(`Circular module dependency detected: ${[...visiting, id].join(' → ')}`)
  }
  visiting.add(id)

  const registry = pickRegistry(stack)
  const entry = lookup(registry, id)
  if (!entry) {
    visiting.delete(id)
    return { id, status: 'missing', reason: `module '${id}' not found in registry ${registry}` }
  }

  // Resolve required modules first so a missing dependency fails before any writes.
  const sourceDir = resolveEntryModuleDir(registry, entry)
  const manifest = readModuleManifest(sourceDir)

  // Register the module's dependencies in the host apps FIRST, so a module
  // package never lands without the libraries its code imports.
  mergeModuleDependencies(projectRoot, manifest)

  // `requires` names capabilities, not packages: `db` / `auth` / `logger`
  // are core providers the template always ships; only entries that exist in
  // the registry become module dependencies.
  const installedIds = new Set(stack.modules)
  for (const dep of manifest.requires ?? []) {
    if (dep === id || installedIds.has(dep)) continue
    if (!lookup(registry, dep)) continue
    const depResult = installInternal(projectRoot, stack, dep, { force: false }, visiting)
    if (depResult.status === 'missing') {
      throw new Error(`Module '${id}' requires '${dep}', which is not available: ${depResult.reason}`)
    }
  }
  visiting.delete(id)

  materializeModule(sourceDir, projectRoot, id)

  // Re-read from the project copy so the recorded manifest matches what landed.
  const installedManifest = readModuleManifest(targetDir)
  ensureModuleServerPackage(targetDir, installedManifest)
  mergeModuleDependencies(projectRoot, installedManifest)
  installModuleWebSupport(projectRoot, targetDir, installedManifest)
  installModuleRoutes(projectRoot, targetDir, installedManifest)
  recordModule(projectRoot, stack, id, installedManifest.version ?? entry.version)

  return { id, status: 'installed', version: installedManifest.version, manifest: installedManifest }
}

/**
 * Make sure a module package has its own package.json in `server/` and the
 * libraries listed in `dependencies.server` there too. A module package is a
 * real workspace package; it must not rely on the host app's hoisting.
 */
function ensureModuleServerPackage(moduleDir: string, manifest: ModuleManifest): void {
  const pkgPath = join(moduleDir, 'server', 'package.json')
  if (!existsSync(pkgPath)) return // modules without a server entry are web-only
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as {
    dependencies?: Record<string, string>
    [key: string]: unknown
  }
  const serverDeps = manifest.dependencies?.server ?? {}
  const merged = { ...(pkg.dependencies ?? {}) }
  let changed = false
  for (const [name, version] of Object.entries(serverDeps)) {
    if (merged[name]) continue
    merged[name] = version
    changed = true
  }
  if (!changed) return
  pkg.dependencies = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`)
}

export function installModule(
  projectRoot: string,
  stack: StackFile,
  id: string,
  options: InstallOptions = {},
): InstallResult {
  return installInternal(projectRoot, stack, id, options, new Set())
}

function mergeModuleDependencies(projectRoot: string, manifest: ModuleManifest): void {
  const deps = manifest.dependencies
  if (!deps) return
  if (deps.server && Object.keys(deps.server).length > 0) {
    mergeAppDependencies(projectRoot, 'api', deps.server)
  }
  if (deps.web && Object.keys(deps.web).length > 0) {
    mergeAppDependencies(projectRoot, 'web', deps.web)
  }
  if (deps.contract && Object.keys(deps.contract).length > 0) {
    mergeDependencies(join(projectRoot, 'package.json'), deps.contract)
  }
}

function recordModule(projectRoot: string, stack: StackFile, id: string, version?: string): void {
  if (!stack.modules.includes(id)) stack.modules.push(id)
  const installed = stack.installed ?? (stack.installed = [])
  const existing = installed.find((m) => m.id === id)
  if (existing) {
    existing.version = version
    existing.registry = pickRegistry(stack)
  } else {
    installed.push({ id, version, registry: pickRegistry(stack) })
  }
  writeStackFile(projectRoot, stack)
}

/** Install several modules and return all results. */
export function installModules(
  projectRoot: string,
  ids: string[],
  options: InstallOptions = {},
): InstallResult[] {
  const stack = readStackFile(projectRoot)
  if (!stack) throw new Error('No elymono.stack.json found in project root.')
  return ids.map((id) => installModule(projectRoot, stack, id, options))
}
