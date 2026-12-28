// ============================================================
// Project root detection utility
// ============================================================

import { existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'

/**
 * Find the project root by looking for package.json with @elysia-stack/core
 * dependency. Searches from cwd upward.
 */
export function findProjectRoot(startDir?: string): string | null {
  let dir = startDir ?? process.cwd()

  // Walk up at most 10 levels
  for (let i = 0; i < 10; i++) {
    const pkgPath = resolve(dir, 'package.json')

    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(
          require('node:fs').readFileSync(pkgPath, 'utf-8'),
        ) as { dependencies?: Record<string, string>; name?: string }

        // Accept if it has @elysia-stack/core or is named elysia-stack-*
        if (
          pkg.dependencies?.['@elysia-stack/core'] ||
          pkg.name?.startsWith('elysia-stack')
        ) {
          return dir
        }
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
