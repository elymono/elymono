// ============================================================
// create command — scaffold a new Elysia-Stack project
// ============================================================

import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { createTable } from '@visulima/tabular'
import { createSpinner } from '@visulima/spinner'
import { findTemplate, getDefaultTemplate, listTemplates, type TemplateDefinition } from '../templates/registry.js'
import { renderTemplate } from '../templates/render.js'

async function handler({ argument, options, logger }: Toolbox): Promise<void> {
  const projectName = argument[0] as string
  const templateId = typeof options.template === 'string' ? options.template : undefined
  const dirOverride = typeof options.dir === 'string' ? options.dir : undefined

  // ── Resolve template ─────────────────────────────────────
  let templates: TemplateDefinition[]
  try {
    templates = listTemplates()
  } catch (err) {
    logger.error((err as Error).message)
    process.exit(1)
  }

  let template: TemplateDefinition
  if (templateId) {
    const found = findTemplate(templateId, templates)
    if (!found) {
      logger.error(`Unknown template '${templateId}'.`)
      logger.error('Available templates:')
      const table = createTable({ showHeader: true })
      table.setHeaders(['ID', 'Name', 'Description'])
      for (const t of templates) {
        table.addRow([t.id, t.name, t.description])
      }
      logger.error(table.toString())
      process.exit(1)
    }
    template = found
  } else {
    // Default to first template when no --template specified
    try {
      template = getDefaultTemplate(templates)
    } catch (err) {
      logger.error((err as Error).message)
      process.exit(1)
    }
  }

  // ── Validate project name ────────────────────────────────
  if (projectName.includes('..')) {
    logger.error(`Invalid project name '${projectName}'. Do not use '..' in path.`)
    process.exit(1)
  }

  // npm package name rules
  if (projectName.length > 214) {
    logger.error('Project name must be ≤ 214 characters.')
    process.exit(1)
  }

  // Strip scope for directory name
  const dirName = projectName.startsWith('@')
    ? projectName.split('/').pop() ?? projectName
    : projectName

  // ── Resolve target directory ─────────────────────────────
  const targetDir = dirOverride
    ? resolve(process.cwd(), dirOverride)
    : resolve(process.cwd(), dirName)

  // Check target directory
  if (existsSync(targetDir)) {
    const contents = readdirSync(targetDir)
    if (contents.length > 0) {
      logger.error(`Directory '${targetDir}' already exists and is not empty.`)
      logger.error(`First conflicting entry: ${contents[0]}`)
      process.exit(1)
    }
    // Empty directory is fine, we'll use it
  }

  // ── Render template ──────────────────────────────────────
  logger.log(`Creating Elysia-Stack project: ${projectName}`)
  logger.log(`Template: ${template.name}`)
  logger.log('')

  try {
    const result = renderTemplate({
      templateDir: template.dir,
      targetDir,
      projectName,
    })

    logger.log(`Rendered ${result.filesCopied} files (${result.filesReplaced} with replacements).`)
  } catch (err) {
    logger.error((err as Error).message)
    process.exit(3)
  }

  // ── Install dependencies ─────────────────────────────────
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
  logger.log(`Created ${projectName} from template "${template.name}".`)
  logger.log('')
  logger.log('Next steps:')
  logger.log(`  cd ${targetDir}`)
  logger.log('  bun dev')

  if (template.notes.length > 0) {
    logger.log('')
    for (const note of template.notes) {
      logger.log(note)
    }
  }

  logger.log('')
}

export default handler

