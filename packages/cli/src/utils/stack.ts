// ============================================================
// Stack file (elymono.stack.json) + module registry helpers
// ============================================================

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type Database = 'sqlite' | 'postgres' | 'mysql'

/** Locked module record written on `add` (used to reinstall/upgrade). */
export interface InstalledModule {
  id: string
  version?: string
  registry?: string
}

export interface StackFile {
  name: string
  stack: string
  database: Database
  modules: string[]
  providers: Record<string, string>
  registries: Record<string, string>
  /** Optional version lock for installed modules. */
  installed?: InstalledModule[]
}

export const STACK_FILE = 'elymono.stack.json'

export function stackFilePath(root: string): string {
  return join(root, STACK_FILE)
}

export function readStackFile(root: string): StackFile | null {
  const path = stackFilePath(root)
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as StackFile
  } catch {
    return null
  }
}

export function writeStackFile(root: string, stack: StackFile): void {
  writeFileSync(stackFilePath(root), `${JSON.stringify(stack, null, 2)}\n`)
}

export function parseModuleList(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((v) => String(v).split(','))
  if (typeof value !== 'string' || value.trim() === '') return []
  return value.split(',').map((s) => s.trim()).filter(Boolean)
}
