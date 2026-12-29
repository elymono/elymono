// ============================================================
// Dependency editor — merge module deps into app package.json
// ============================================================

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type DependencyField = 'dependencies' | 'devDependencies'

interface PackageJson {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  [key: string]: unknown
}

export interface MergeResult {
  added: string[]
  skipped: string[]
}

/**
 * Merge `deps` into `dependencies` of the package.json at `pkgPath`.
 * Existing entries are kept (the project may pin a different version);
 * missing entries are added. Returns which packages were actually added.
 */
export function mergeDependencies(
  pkgPath: string,
  deps: Record<string, string>,
  field: DependencyField = 'dependencies',
): MergeResult {
  const result: MergeResult = { added: [], skipped: [] }
  if (!existsSync(pkgPath)) return result

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as PackageJson
  const target = pkg[field] ?? {}
  let changed = false

  for (const [name, version] of Object.entries(deps)) {
    if (target[name]) {
      result.skipped.push(name)
      continue
    }
    target[name] = version
    result.added.push(name)
    changed = true
  }

  if (changed) {
    pkg[field] = Object.fromEntries(Object.entries(target).sort(([a], [b]) => a.localeCompare(b)))
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`)
  }
  return result
}

/** Convenience: merge into apps/api or apps/web package.json. */
export function mergeAppDependencies(
  projectRoot: string,
  target: 'api' | 'web',
  deps: Record<string, string>,
): MergeResult {
  return mergeDependencies(join(projectRoot, 'apps', target, 'package.json'), deps)
}
