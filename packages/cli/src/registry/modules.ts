// ============================================================
// Module registry — resolve, fetch and materialize module packages
// ============================================================

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { syncTemplatesRepo } from '../templates/registry.js'

/** Default registry for projects that have no registry configured. */
export const DEFAULT_REGISTRY = 'https://elymono.dev/r'

/** Index file inside a registry root. */
export const REGISTRY_INDEX = 'index.json'

/** A module source: either a git checkout or a local directory. */
export type ModuleSource =
  | {
      type: 'git'
      repo: string
      path: string
      ref?: string
    }
  | {
      type: 'local'
      path: string
    }

export interface ModuleRegistryEntry {
  id: string
  name?: string
  version?: string
  title?: string
  description?: string
  /** Where to fetch the module package from. Omitted for bundled registry modules. */
  source?: ModuleSource
}

export interface ModuleRegistryIndex {
  registryVersion?: number
  modules?: ModuleRegistryEntry[]
}

export interface ModuleManifest {
  name: string
  version?: string
  title?: string
  description?: string
  provides?: string[]
  requires?: string[]
  optional?: string[]
  /** Optional overrides for the module's server / web entry files. */
  server?: { entry?: string }
  /** Next.js page routes the module contributes to apps/web. */
  web?: {
    next?: {
      routes?: Record<string, string | { page: string; layout?: 'app' | 'auth' | 'bare' }>
    }
  }
  /** Environment variables the module reads (for .env.example). */
  env?: Record<string, { default?: string; secret?: boolean; description?: string }>
  /** Dependencies merged into apps/api or apps/web on add. */
  dependencies?: {
    server?: Record<string, string>
    web?: Record<string, string>
    /** Shared by server and web (contract types). Merged into the root package. */
    contract?: Record<string, string>
  }
}

// ─── Registry resolution ────────────────────────────────────

function isLocalPath(registry: string): boolean {
  return registry.startsWith('.') || registry.startsWith('/') || registry.startsWith('file://')
}

/**
 * Registry entries are resolved relative to a "registry root" that contains
 * `index.json`. Supported forms:
 *
 *   - `file:///path/to/repo` or a plain local path → that directory
 *   - `https://github.com/owner/repo.git` / `default` / empty → templates cache
 */
function resolveRegistryRoot(registry: string): string {
  if (isLocalPath(registry)) {
    const dir = registry.startsWith('file://') ? resolve(registry.slice('file://'.length)) : resolve(registry)
    if (!existsSync(dir)) {
      throw new Error(`Registry path not found: ${dir}`)
    }
    return dir
  }
  // The official registry ships with the templates repository.
  return syncTemplatesRepo()
}

/** Read the module index for a registry name or URL. */
export function readRegistryIndex(registry: string): ModuleRegistryIndex {
  const root = resolveRegistryRoot(registry)
  const candidates = [join(root, 'registry', REGISTRY_INDEX), join(root, REGISTRY_INDEX)]
  for (const indexPath of candidates) {
    if (!existsSync(indexPath)) continue
    try {
      return JSON.parse(readFileSync(indexPath, 'utf-8')) as ModuleRegistryIndex
    } catch {
      return {}
    }
  }
  return {}
}

/** Absolute root directory of a registry (`index.json` lives here). */
export function resolveRegistryDir(registry: string): string {
  return resolveRegistryRoot(registry)
}

/**
 * Resolve a module entry to its local package directory.
 * `source.type = "git"` clones/fetches the module library repository and
 * checks out `path`; `local` resolves against a local registry checkout.
 */
export function resolveEntryModuleDir(registry: string, entry: ModuleRegistryEntry): string {
  // Every module must declare where its package lives. The official registry
  // uses git sources pointing at the module library repository
  // (e.g. elymono/modules); there is no bundled fallback.
  if (!entry.source) {
    throw new Error(`Module '${entry.id}' has no source in registry ${registry}`)
  }
  if (entry.source.type === 'local') {
    // A local registry (path/file) may point at a sibling checkout: resolve
    // relative `local.path` against the registry root.
    const root = isLocalPath(registry) ? resolveRegistryRoot(registry) : syncTemplatesRepo()
    const dir = isAbsolute(entry.source.path) ? entry.source.path : resolve(root, entry.source.path)
    if (!existsSync(dir)) throw new Error(`Module source directory not found: ${dir}`)
    return dir
  }
  return resolveModuleSource(entry.source)
}

/** Find one module entry in a registry. */
export function findRegistryModule(
  registry: string,
  id: string,
): ModuleRegistryEntry | undefined {
  return (readRegistryIndex(registry).modules ?? []).find((m) => m.id === id)
}

// ─── Module source fetching ─────────────────────────────────

function moduleCacheDir(): string {
  if (process.env.ELYMONO_MODULES_DIR) {
    return resolve(process.env.ELYMONO_MODULES_DIR)
  }
  const base = process.env.XDG_CACHE_HOME
    ? resolve(process.env.XDG_CACHE_HOME, 'elymono')
    : join(process.env.HOME ?? process.cwd(), '.cache', 'elymono')
  return resolve(base, 'modules')
}

/**
 * Resolve a module source to a directory that holds the module package
 * (`module.json` + optional `server/`, `web/`, `contract/`).
 */
export function resolveModuleSource(source: ModuleSource): string {
  if (source.type === 'local') {
    if (!isAbsolute(source.path)) {
      throw new Error(`Local module source must be an absolute path: ${source.path}`)
    }
    const dir = resolve(source.path)
    if (!existsSync(dir)) {
      throw new Error(`Module source directory not found: ${dir}`)
    }
    return dir
  }

  const cacheRoot = moduleCacheDir()
  // One checkout per repository so multiple module repos don't collide.
  const slug = source.repo.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(-60)
  const checkout = join(cacheRoot, slug || 'repo')
  const ref = source.ref ?? 'main'

  if (!existsSync(join(checkout, '.git'))) {
    mkdirSync(cacheRoot, { recursive: true })
    const clone = Bun.spawnSync(
      ['git', 'clone', '--depth', '1', '--branch', ref, source.repo, checkout],
      { stdout: 'pipe', stderr: 'pipe' },
    )
    if (clone.exitCode !== 0) {
      const stderr = new TextDecoder().decode(clone.stderr).trim()
      throw new Error(`Failed to clone module repository ${source.repo}: ${stderr || 'git clone failed'}`)
    }
  } else {
    const fetch = Bun.spawnSync(
      ['git', '-C', checkout, 'fetch', '--depth', '1', 'origin', ref],
      { stdout: 'pipe', stderr: 'pipe' },
    )
    if (fetch.exitCode === 0) {
      Bun.spawnSync(['git', '-C', checkout, 'reset', '--hard', 'FETCH_HEAD'], {
        stdout: 'pipe',
        stderr: 'pipe',
      })
    }
  }

  const dir = resolve(checkout, source.path)
  if (!existsSync(dir)) {
    throw new Error(`Module path '${source.path}' not found in ${source.repo}`)
  }
  return dir
}

/** Read the manifest of a resolved module package. */
export function readModuleManifest(moduleDir: string): ModuleManifest {
  const manifestPath = join(moduleDir, 'module.json')
  if (!existsSync(manifestPath)) {
    throw new Error(`module.json missing in ${moduleDir}`)
  }
  try {
    return JSON.parse(readFileSync(manifestPath, 'utf-8')) as ModuleManifest
  } catch {
    throw new Error(`Invalid module.json in ${moduleDir}`)
  }
}

/**
 * Copy a resolved module package into `<projectRoot>/modules/<id>`.
 * Existing files are replaced (the caller checks `--force`).
 */
export function materializeModule(moduleDir: string, projectRoot: string, id: string): string {
  const dest = join(projectRoot, 'modules', id)
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true })
  mkdirSync(dest, { recursive: true })
  cpSync(moduleDir, dest, {
    recursive: true,
    filter: (src) => {
      const rel = relative(moduleDir, src).split('\\')
      return !rel.includes('node_modules') && !rel.includes('.git')
    },
  })
  return dest
}
