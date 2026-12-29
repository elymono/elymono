// ============================================================
// Template Registry — fetch templates from the remote repo
// ============================================================

import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** Official templates repository (override with ELYMONO_TEMPLATES_REPO). */
const DEFAULT_TEMPLATES_REPO = 'https://github.com/elymono/templates.git'

export const TEMPLATES_REPO =
  process.env.ELYMONO_TEMPLATES_REPO ?? DEFAULT_TEMPLATES_REPO

export const TEMPLATES_BRANCH =
  process.env.ELYMONO_TEMPLATES_BRANCH ?? 'main'

/** Root index file of the templates repository. */
export const TEMPLATES_INDEX = 'elymono.stack.json'

export type TemplateId = string

export interface TemplateDefinition {
  id: TemplateId
  name: string
  description: string
  defaultProjectName: string
  /** Absolute path to the template directory */
  dir: string
  /** Additional notes printed after successful creation */
  notes: readonly string[]
}

interface TemplateMeta {
  name?: string
  description?: string
  defaultProjectName?: string
  notes?: string[]
  /** Template directory relative to the repository root */
  dir?: string
}

/** A starter stack declared in the template index. */
export interface StarterStackMeta {
  title?: string
  description?: string
  providers?: Record<string, string>
  modules?: string[]
}

export interface TemplateIndex {
  templates?: Record<string, TemplateMeta>
  stacks?: Record<string, StarterStackMeta>
}

/** Cache directory used for the cloned templates repository. */
export function templatesCacheDir(): string {
  if (process.env.ELYMONO_TEMPLATES_DIR) {
    return resolve(process.env.ELYMONO_TEMPLATES_DIR)
  }
  const base = process.env.XDG_CACHE_HOME
    ? resolve(process.env.XDG_CACHE_HOME, 'elymono')
    : join(process.env.HOME ?? process.cwd(), '.cache', 'elymono')
  return resolve(base, 'templates')
}

/**
 * Clone or update the templates repository into the cache directory.
 * Returns the path to the repository root.
 */
export function syncTemplatesRepo(): string {
  const repoDir = templatesCacheDir()

  // A local directory (set via ELYMONO_TEMPLATES_DIR) is used as-is: it may be
  // a plain checkout or a working tree with uncommitted changes.
  if (process.env.ELYMONO_TEMPLATES_DIR || !TEMPLATES_REPO.startsWith('http')) {
    if (!existsSync(repoDir)) {
      throw new Error(`Templates directory not found: ${repoDir}`)
    }
    return repoDir
  }

  if (!existsSync(join(repoDir, '.git'))) {
    const result = Bun.spawnSync(
      ['git', 'clone', '--depth', '1', '--branch', TEMPLATES_BRANCH, TEMPLATES_REPO, repoDir],
      { stdout: 'pipe', stderr: 'pipe' },
    )
    if (result.exitCode !== 0) {
      const stderr = new TextDecoder().decode(result.stderr).trim()
      throw new Error(
        `Failed to clone templates repository ${TEMPLATES_REPO}: ${stderr || 'git clone failed'}`,
      )
    }
  } else if (TEMPLATES_REPO === DEFAULT_TEMPLATES_REPO) {
    const result = Bun.spawnSync(
      ['git', '-C', repoDir, 'fetch', '--depth', '1', 'origin', TEMPLATES_BRANCH],
      { stdout: 'pipe', stderr: 'pipe' },
    )
    if (result.exitCode === 0) {
      Bun.spawnSync(['git', '-C', repoDir, 'reset', '--hard', `origin/${TEMPLATES_BRANCH}`], {
        stdout: 'pipe',
        stderr: 'pipe',
      })
    }
    // A failed fetch is non-fatal: fall back to the cached copy.
  }

  return repoDir
}

/** Read `elymono.stack.json` from the repository root. */
export function readTemplateIndex(root: string): TemplateIndex {
  const indexPath = join(root, TEMPLATES_INDEX)
  if (!existsSync(indexPath)) return {}
  try {
    return JSON.parse(readFileSync(indexPath, 'utf-8')) as TemplateIndex
  } catch {
    return {}
  }
}

/**
 * Describe every template declared in `elymono.stack.json`.
 * Each entry points at its directory via `dir` (relative to the repo root,
 * default `templates/<id>`).
 */
export function listTemplates(): TemplateDefinition[] {
  const root = syncTemplatesRepo()
  const index = readTemplateIndex(root)
  const definitions: TemplateDefinition[] = []

  for (const [id, meta] of Object.entries(index.templates ?? {})) {
    const dir = resolve(root, meta.dir ?? join('templates', id))
    if (!existsSync(dir)) continue
    definitions.push({
      id,
      name: meta.name ?? id,
      description: meta.description ?? '',
      defaultProjectName: meta.defaultProjectName ?? 'my-app',
      dir,
      notes: meta.notes ?? [],
    })
  }

  return definitions.sort((a, b) => a.id.localeCompare(b.id))
}

export function findTemplate(id: string, templates = listTemplates()): TemplateDefinition | undefined {
  return templates.find((t) => t.id === id)
}

export function getDefaultTemplate(templates = listTemplates()): TemplateDefinition {
  const template = templates.find((t) => t.id === 'base') ?? templates[0]
  if (!template) {
    throw new Error(`No templates found in ${TEMPLATES_REPO}`)
  }
  return template
}
