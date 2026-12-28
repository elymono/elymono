// ============================================================
// Template Registry — fetch templates from the remote repo
// ============================================================

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** Official templates repository (override with ELYSIA_STACK_TEMPLATES_REPO). */
export const TEMPLATES_REPO =
  process.env.ELYSIA_STACK_TEMPLATES_REPO ?? 'https://github.com/Elysia-Stack/templates.git'

export const TEMPLATES_BRANCH =
  process.env.ELYSIA_STACK_TEMPLATES_BRANCH ?? 'main'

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
}

interface TemplateIndex {
  templates?: Record<string, TemplateMeta>
}

/** Cache directory used for the cloned templates repository. */
export function templatesCacheDir(): string {
  if (process.env.ELYSIA_STACK_TEMPLATES_DIR) {
    return resolve(process.env.ELYSIA_STACK_TEMPLATES_DIR)
  }
  const base = process.env.XDG_CACHE_HOME
    ? resolve(process.env.XDG_CACHE_HOME, 'elysia-stack')
    : join(process.env.HOME ?? process.cwd(), '.cache', 'elysia-stack')
  return resolve(base, 'templates')
}

/**
 * Clone or update the templates repository into the cache directory.
 * Returns the path to the templates root: the clone's `templates/` dir when the
 * repository nests templates there, otherwise the clone root (one directory per template).
 */
export function syncTemplatesRepo(): string {
  const repoDir = templatesCacheDir()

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
  } else {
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

  const nested = join(repoDir, 'templates')
  return existsSync(nested) && readdirSync(nested).length > 0 ? nested : repoDir
}

function readTemplateIndex(root: string): TemplateIndex {
  const indexPath = join(root, 'template.json')
  if (!existsSync(indexPath)) return {}
  try {
    return JSON.parse(readFileSync(indexPath, 'utf-8')) as TemplateIndex
  } catch {
    return {}
  }
}

/**
 * Describe every template directory found in the repository.
 * The `id` is the directory name; optional metadata comes from the repo root's
 * `template.json` (`{ "templates": { "<id>": { name, description, notes } } }`).
 */
export function listTemplates(): TemplateDefinition[] {
  const root = syncTemplatesRepo()
  const index = readTemplateIndex(root)
  const definitions: TemplateDefinition[] = []

  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const dir = join(root, entry.name)
    const meta = index.templates?.[entry.name] ?? {}
    definitions.push({
      id: entry.name,
      name: meta.name ?? entry.name,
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
  const template = templates.find((t) => t.id === 'api') ?? templates[0]
  if (!template) {
    throw new Error(`No templates found in ${TEMPLATES_REPO}`)
  }
  return template
}
