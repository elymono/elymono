// ============================================================
// create command — scaffold a new Elymono project
// ============================================================

import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Toolbox } from '@visulima/cerebro'
import { createTable } from '@visulima/tabular'
import { createSpinner } from '@visulima/spinner'
import { bold, cyan, dim } from '@visulima/colorize'
import { findTemplate, getDefaultTemplate, listTemplates, type TemplateDefinition } from '../templates/registry.js'
import { renderTemplate } from '../templates/render.js'
import { banner, fail, ok, step } from '../ui/banner.js'
import { parseModuleList, writeStackFile, type Database, type StackFile } from '../utils/stack.js'
import { installModule } from '../registry/install.js'
import { readTemplateIndex, syncTemplatesRepo } from '../templates/registry.js'

/** The CLI commands directory — used to run subcommands without going through PATH. */
const COMMANDS_DIR = dirname(fileURLToPath(import.meta.url))

const DATABASES: readonly Database[] = ['sqlite', 'postgres', 'mysql']
const DEFAULT_PROVIDERS: Record<Database, Record<string, string>> = {
  sqlite: { db: 'db-sqlite', queue: 'queue-db' },
  postgres: { db: 'db-postgres', queue: 'queue-db' },
  mysql: { db: 'db-mysql', queue: 'queue-db' },
}

function listTemplatesTable(templates: TemplateDefinition[]): string {
  const table = createTable({ showHeader: true })
  table.setHeaders(['ID', 'Name', 'Description'])
  for (const t of templates) table.addRow([t.id, t.name, t.description])
  return table.toString()
}

async function handler({ argument, options, logger }: Toolbox): Promise<void> {
  const version = (await Bun.file(new URL('../../package.json', import.meta.url)).json() as { version?: string }).version ?? ''
  const rawName = typeof argument[0] === 'string' ? argument[0] : ''
  if (rawName.trim() === '') {
    logger.error(fail('Missing project name. Usage: elymono create <name>'))
    process.exit(1)
  }
  const templateId = typeof options.template === 'string' ? options.template : undefined
  const dirOverride = typeof options.dir === 'string' ? options.dir : undefined
  const stackName = typeof options.stack === 'string' ? options.stack : 'api'
  const database = (typeof options.database === 'string' ? options.database : 'sqlite') as Database
  const extraModules = parseModuleList(options.modules as unknown)

  logger.log(banner(version))
  logger.log('')

  // Stacks come from the templates repository index so the CLI never claims
  // a module the registry cannot actually provide.
  let stacks: Record<string, { title?: string; modules?: string[] }> = {}
  try {
    stacks = readTemplateIndex(syncTemplatesRepo()).stacks ?? {}
  } catch {
    stacks = {}
  }
  if (!stacks[stackName]) {
    const names = Object.keys(stacks)
    logger.error(
      fail(`Unknown stack '${stackName}'.${names.length > 0 ? ` Use one of: ${names.join(', ')}` : ''}`),
    )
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
  logger.log(step(`Stack: ${bold(stackName)} ${dim(`(${stacks[stackName]!.title ?? stackName})`)}`))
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
  const modules = Array.from(new Set([...((stacks[stackName]?.modules as string[] | undefined) ?? []), ...extraModules]))
  const stackFile: StackFile = {
    name: rawName,
    stack: stackName,
    database,
    modules: [],
    providers: DEFAULT_PROVIDERS[database]!,
    registries: { default: 'https://elymono.dev/r' },
  }
  writeStackFile(targetDir, stackFile)
  logger.log(ok(`Wrote ${cyan('elymono.stack.json')}`))

  // ── Install module packages ──────────────────────────────
  // Modules are real packages pulled from the registry (see registry/modules.ts).
  // They are NOT inlined into the template.
  const failedModules: string[] = []
  for (const mod of modules) {
    try {
      const result = installModule(targetDir, stackFile, mod, { force: false })
      if (result.status === 'missing') {
        failedModules.push(`${mod}: ${result.reason ?? 'not found'}`)
      } else {
        logger.log(ok(`Installed module ${bold(mod)}${result.version ? ` ${result.version}` : ''}`))
      }
    } catch (err) {
      failedModules.push(`${mod}: ${(err as Error).message}`)
    }
  }
  if (failedModules.length > 0) {
    logger.log('')
    logger.error(fail('Some modules could not be installed:'))
    for (const f of failedModules) logger.error(`  - ${f}`)
    logger.error('The project was created without them. Install later with:')
    for (const mod of modules) logger.error(`  elymono add ${mod}`)
    logger.error('')
  }
  writeStackFile(targetDir, stackFile)

  // ── Generate derived files (modules.gen.ts, .env.example) ─
  const genProc = Bun.spawn([process.execPath, resolve(COMMANDS_DIR, '..', 'cli.ts'), 'gen'], {
    cwd: targetDir,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const genCode = await genProc.exited
  if (genCode !== 0) {
    const genErr = await new Response(genProc.stderr).text()
    logger.error(fail('elymono gen failed after scaffolding:'))
    if (genErr.trim()) logger.error(genErr.trimEnd())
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
