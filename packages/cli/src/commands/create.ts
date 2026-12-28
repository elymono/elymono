// ============================================================
// create command — scaffold a new Elysia-Stack project
// ============================================================

import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { createTable } from '@visulima/tabular'
import { createSpinner } from '@visulima/spinner'
import { bold, cyan, dim } from '@visulima/colorize'
import { findTemplate, getDefaultTemplate, listTemplates, type TemplateDefinition } from '../templates/registry.js'
import { renderTemplate } from '../templates/render.js'
import { banner, fail, ok, step } from '../ui/banner.js'
import { parseModuleList, writeStackFile, type Database, type StackFile } from '../utils/stack.js'

const DATABASES: readonly Database[] = ['sqlite', 'postgres', 'mysql']
const DEFAULT_PROVIDERS: Record<Database, Record<string, string>> = {
  sqlite: { db: 'db-sqlite', queue: 'queue-db' },
  postgres: { db: 'db-postgres', queue: 'queue-db' },
  mysql: { db: 'db-mysql', queue: 'queue-db' },
}

const STACKS: Record<string, { title: string; modules: string[] }> = {
  api: { title: 'API starter', modules: ['security'] },
  saas: { title: 'SaaS starter', modules: ['auth', 'tenancy', 'billing', 'security', 'rate-limit'] },
}

function listTemplatesTable(templates: TemplateDefinition[]): string {
  const table = createTable({ showHeader: true })
  table.setHeaders(['ID', 'Name', 'Description'])
  for (const t of templates) table.addRow([t.id, t.name, t.description])
  return table.toString()
}

async function handler({ argument, options, logger }: Toolbox): Promise<void> {
  const version = (await Bun.file(new URL('../../package.json', import.meta.url)).json() as { version?: string }).version ?? ''
  const rawName = argument[0] as string
  const templateId = typeof options.template === 'string' ? options.template : undefined
  const dirOverride = typeof options.dir === 'string' ? options.dir : undefined
  const stackName = typeof options.stack === 'string' ? options.stack : 'api'
  const database = (typeof options.database === 'string' ? options.database : 'sqlite') as Database
  const extraModules = parseModuleList(options.modules as unknown)

  logger.log(banner(version))
  logger.log('')

  if (!STACKS[stackName]) {
    logger.error(fail(`Unknown stack '${stackName}'. Use one of: ${Object.keys(STACKS).join(', ')}`))
    process.exit(1)
  }
  if (!DATABASES.includes(database)) {
    logger.error(fail(`Unknown database '${database}'. Use one of: ${DATABASES.join(', ')}`))
    process.exit(1)
  }

  // ── Resolve template ─────────────────────────────────────
  let templates: TemplateDefinition[]
  try {
    const spinner = createSpinner('Fetching templates...').start()
    templates = listTemplates()
    spinner.succeed(`Found ${templates.length} template(s)`)
  } catch (err) {
    logger.error(fail((err as Error).message))
    process.exit(1)
  }

  let template: TemplateDefinition
  if (templateId) {
    const found = findTemplate(templateId, templates)
    if (!found) {
      logger.error(fail(`Unknown template '${templateId}'.`))
      logger.error('Available templates:')
      logger.error(listTemplatesTable(templates))
      process.exit(1)
    }
    template = found
  } else {
    try {
      template = getDefaultTemplate(templates)
    } catch (err) {
      logger.error(fail((err as Error).message))
      process.exit(1)
    }
  }

  // ── Validate project name ────────────────────────────────
  if (rawName.includes('..')) {
    logger.error(fail(`Invalid project name '${rawName}'. Do not use '..' in path.`))
    process.exit(1)
  }
  if (rawName.length > 214) {
    logger.error(fail('Project name must be ≤ 214 characters.'))
    process.exit(1)
  }

  // Strip scope for directory name
  const dirName = rawName.startsWith('@') ? rawName.split('/').pop() ?? rawName : rawName
  const targetDir = dirOverride ? resolve(process.cwd(), dirOverride) : resolve(process.cwd(), dirName)

  if (existsSync(targetDir) && readdirSync(targetDir).length > 0) {
    logger.error(fail(`Directory '${targetDir}' already exists and is not empty.`))
    process.exit(1)
  }

  // ── Render ───────────────────────────────────────────────
  logger.log(step(`Template: ${bold(template.name)} ${dim(`(${template.id})`)}`))
  logger.log(step(`Stack: ${bold(stackName)} ${dim(`(${STACKS[stackName]!.title})`)}`))
  logger.log(step(`Database: ${bold(database)}`))
  logger.log('')

  let renderResult: { filesCopied: number; filesReplaced: number }
  try {
    const spinner = createSpinner('Rendering project...').start()
    renderResult = renderTemplate({ templateDir: template.dir, targetDir, projectName: rawName })
    spinner.succeed(`Rendered ${renderResult.filesCopied} files (${renderResult.filesReplaced} replaced)`)
  } catch (err) {
    logger.error(fail((err as Error).message))
    process.exit(3)
  }

  // ── Write stack file ─────────────────────────────────────
  const modules = Array.from(new Set([...STACKS[stackName]!.modules, ...extraModules]))
  const stackFile: StackFile = {
    name: rawName,
    stack: stackName,
    database,
    modules,
    providers: DEFAULT_PROVIDERS[database]!,
    registries: { default: 'https://elysia-stack.dev/r' },
  }
  writeStackFile(targetDir, stackFile)
  logger.log(ok(`Wrote ${cyan('elysia.stack.json')}`))

  // Create placeholder modules directories for declared modules
  for (const mod of modules) {
    const modDir = resolve(targetDir, 'modules', mod)
    if (!existsSync(modDir)) {
      const { mkdirSync } = await import('node:fs')
      mkdirSync(modDir, { recursive: true })
      writeFileSync(
        resolve(modDir, 'module.json'),
        `${JSON.stringify({ name: mod, version: '0.1.0', title: mod, provides: [], requires: [], optional: [] }, null, 2)}\n`,
      )
    }
  }

  // ── Install ──────────────────────────────────────────────
  if (options.install !== false) {
    logger.log('')
    const spinner = createSpinner('Installing dependencies...').start()
    const proc = Bun.spawn(['bun', 'install'], {
      cwd: targetDir,
      stdio: ['inherit', 'pipe', 'pipe'],
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    if (exitCode === 0) {
      spinner.succeed('Dependencies installed')
    } else {
      spinner.failed(`bun install failed (exit code ${exitCode})`)
      if (stdout.trim()) logger.error(stdout.trimEnd())
      if (stderr.trim()) logger.error(stderr.trimEnd())
      logger.error('')
      logger.error('You can install manually:')
      logger.error(`  cd ${targetDir}`)
      logger.error('  bun install')
      process.exit(2)
    }
  }

  // ── Success output ───────────────────────────────────────
  logger.log('')
  logger.log(bold(ok(`Created ${rawName}`)))
  logger.log(dim(`  ${targetDir}`))
  if (modules.length > 0) {
    logger.log('')
    logger.log(`Modules: ${modules.map((m) => cyan(m)).join(' ')}`)
  }
  logger.log('')
  logger.log(bold('Next steps:'))
  logger.log(`  ${cyan('cd')} ${targetDir}`)
  logger.log(`  ${cyan('bun dev')}`)
  if (template.notes.length > 0) {
    logger.log('')
    for (const note of template.notes) logger.log(note)
  }
  logger.log('')
}

export default handler
