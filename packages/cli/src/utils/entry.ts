// ============================================================
// Default entry point resolution
// ============================================================

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Candidates checked in order when no entry point is passed explicitly.
 * `src/index.ts` is the process entry of current templates; `src/app.ts`
 * keeps projects generated before the entry was split working unchanged.
 */
export const DEFAULT_ENTRIES = ['src/index.ts', 'src/app.ts'] as const

/**
 * Resolve the entry point for dev/build.
 *
 * An explicit argument always wins, even if the file does not exist — the
 * caller reports that as an error. Otherwise the first existing default is
 * returned, or undefined when none exists.
 */
export function resolveEntry(projectRoot: string, explicit?: string): string | undefined {
  if (explicit !== undefined) return explicit

  for (const candidate of DEFAULT_ENTRIES) {
    if (existsSync(resolve(projectRoot, candidate))) return candidate
  }

  return undefined
}
