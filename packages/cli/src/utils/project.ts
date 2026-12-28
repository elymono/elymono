// ============================================================
// Project root detection utility
// ============================================================

import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/**
 * Find the project root by looking for a package.json with an
 * @elymono dependency or an elymono* name, or an
 * elymono.stack.json file. Searches from cwd upward.
 */
export function findProjectRoot(startDir?: string): string | null {
  let dir = startDir ?? process.cwd()

  // Walk up at most 10 levels
  for (let i = 0; i < 10; i++) {
    if (existsSync(resolve(dir, 'elymono.stack.json'))) return dir

    const pkgPath = resolve(dir, 'package.json')
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as {
          dependencies?: Record<string, string>
          devDependencies?: Record<string, string>
          name?: string
        }

        const hasElysia =
          Boolean(pkg.dependencies?.['@elymono/core']) ||
          Boolean(pkg.devDependencies?.['@elymono/create-stack']) ||
          pkg.name?.startsWith('elymono') === true

        if (hasElysia) return dir
      } catch {
        // Invalid package.json, continue searching
      }
    }

    const parent = dirname(dir)
    if (parent === dir) break // Reached filesystem root
    dir = parent
  }

  return null
}
