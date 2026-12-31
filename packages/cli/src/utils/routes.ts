// ============================================================
// Web route materialization — copy module pages into apps/web
// ============================================================

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import type { ModuleManifest } from '../registry/modules.js'

export interface WebRoute {
  /** Route path, e.g. `/settings/billing` */
  path: string
  /** Page file relative to the module dir, e.g. `web/pages/pricing.tsx` */
  page: string
  /** app | auth | bare — picks the layout the page renders inside */
  layout?: 'app' | 'auth' | 'bare'
}

interface WebSpec {
  next?: {
    routes?: Record<string, WebRoute | string>
  }
}

/** The web shape of a module.json (kept loose so both flat and nested specs parse). */
interface ModuleWebSpec {
  web?: WebSpec['next'] | { next?: WebSpec['next'] }
}

/** Normalize the module.json web shapes into a single list. */
export function readWebRoutes(manifest: ModuleManifest): WebRoute[] {
  const web = (manifest as unknown as ModuleWebSpec).web
  const next = web && 'next' in web ? web.next : (web as WebSpec['next'] | undefined)
  const routes = next?.routes ?? {}
  const out: WebRoute[] = []
  for (const [path, value] of Object.entries(routes)) {
    if (typeof value === 'string') {
      out.push({ path, page: value, layout: 'app' })
    } else {
      out.push({ path, page: value.page, layout: value.layout ?? 'app' })
    }
  }
  return out
}

/** Target file for a route inside apps/web. */
export function routePageTarget(projectRoot: string, route: WebRoute): string {
  const relativePath = route.path.replace(/^\/+/, '')
  const root = route.layout === 'app' || route.layout === undefined ? 'app/(app)' : 'app'
  return resolve(projectRoot, 'apps', 'web', root, relativePath, 'page.tsx')
}

export interface RouteInstallResult {
  path: string
  status: 'installed' | 'skipped'
}

/**
 * Copy a module's pages into apps/web route files.
 * `specifierRewrite` maps the import prefix used inside the module pages
 * (`@module/`) to a project-relative alias (e.g. `@/modules/<id>/`).
 */
export function installModuleRoutes(
  projectRoot: string,
  moduleDir: string,
  manifest: ModuleManifest,
): RouteInstallResult[] {
  const results: RouteInstallResult[] = []
  for (const route of readWebRoutes(manifest)) {
    const source = resolve(moduleDir, route.page)
    if (!existsSync(source)) {
      throw new Error(`Web page for '${route.path}' not found in module: ${route.page}`)
    }
    const target = routePageTarget(projectRoot, route)
    if (existsSync(target)) {
      results.push({ path: route.path, status: 'skipped' })
      continue
    }
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, rewriteModuleImports(readFileSync(source, 'utf-8'), manifest.name, projectRoot, target))
    results.push({ path: route.path, status: 'installed' })
  }
  return results
}

/**
 * Map `@module/<rel>` in a copied page to a relative import that points at
 * `apps/web/src/modules/<id>/<rel>` from the page's final location.
 */
function rewriteModuleImports(content: string, moduleId: string, projectRoot: string, targetFile: string): string {
  const supportRoot = resolve(projectRoot, 'apps', 'web', 'src', 'modules', moduleId)
  const rel = relative(dirname(targetFile), supportRoot).split('\\').join('/')
  const prefix = rel.startsWith('.') ? rel : `./${rel}`
  return content.replaceAll('@module/', `${prefix}/`)
}

/** Remove module route pages that were copied into apps/web. */
export function removeModuleRoutes(projectRoot: string, manifest: ModuleManifest): void {
  const root = resolve(projectRoot, 'apps', 'web', 'app')
  for (const route of readWebRoutes(manifest)) {
    const target = routePageTarget(projectRoot, route)
    if (existsSync(target)) rmSync(target, { force: true })
    let dir = dirname(target)
    while (dir.startsWith(root) && dir !== root) {
      try {
        if (readdirSync(dir).length > 0) break
        rmSync(dir, { recursive: true, force: true })
      } catch {
        break
      }
      dir = dirname(dir)
    }
  }
}

/**
 * Copy a module's shared web helpers (components, lib) into
 * `apps/web/src/modules/<id>/` so route pages can import them.
 */
export function installModuleWebSupport(projectRoot: string, moduleDir: string, manifest: ModuleManifest): void {
  const src = resolve(moduleDir, 'web')
  if (!existsSync(src)) return
  const dest = resolve(projectRoot, 'apps', 'web', 'src', 'modules', manifest.name)
  const dirs = ['components', 'lib']
  for (const dir of dirs) {
    if (!existsSync(resolve(src, dir))) continue
    cpSync(resolve(src, dir), resolve(dest, dir), { recursive: true })
  }
  // The module's public contract (TypeBox schemas + derived types) is copied
  // next to the web helpers so pages, components and API clients type their
  // requests/responses from the same source the server validates with.
  const contract = resolve(moduleDir, 'contract')
  if (existsSync(contract)) {
    cpSync(contract, resolve(dest, 'contract'), { recursive: true })
  }
  // Web helpers refer to the contract through the virtual `@module/` prefix
  // (the same prefix pages use); resolve it to the copied contract folder.
  for (const file of listTsFiles(dest)) {
    const content = readFileSync(file, 'utf-8')
    if (!content.includes('@module/')) continue
    writeFileSync(file, content.replaceAll('@module/', resolveModulePrefix(file, dest)))
  }
}

/** All .ts/.tsx files under `dir`. */
function listTsFiles(dir: string): string[] {
  const out: string[] = []
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name)
    if (entry.isDirectory()) out.push(...listTsFiles(full))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

/** Relative import path (with trailing slash) from `file` to `dest`. */
function resolveModulePrefix(file: string, dest: string): string {
  const rel = relative(dirname(file), dest).split('\\').join('/')
  const prefix = rel.startsWith('.') ? rel : `./${rel}`
  return `${prefix}/`
}
