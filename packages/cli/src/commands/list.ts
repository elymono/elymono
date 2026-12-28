// ============================================================
// list command — list templates, starters and modules
// ============================================================

import type { Toolbox } from '@visulima/cerebro'
import { createTable } from '@visulima/tabular'
import { bold, dim } from '@visulima/colorize'
import { listTemplates, readTemplateIndex, syncTemplatesRepo } from '../templates/registry.js'
import { banner, fail } from '../ui/banner.js'

async function handler({ logger }: Toolbox): Promise<void> {
  const version = (await Bun.file(new URL('../../package.json', import.meta.url)).json() as { version?: string }).version ?? ''
  logger.log(banner(version))
  logger.log('')

  let templates
  try {
    templates = listTemplates()
  } catch (err) {
    logger.error(fail((err as Error).message))
    process.exit(1)
  }

  const table = createTable({ showHeader: true })
  table.setHeaders(['ID', 'Name', 'Description'])
  for (const template of templates) {
    table.addRow([template.id, template.name, template.description])
  }
  logger.log(bold('Templates'))
  logger.log(table.toString())

  // Starters from the templates repo root index
  let index: ReturnType<typeof readTemplateIndex> | undefined
  try {
    index = readTemplateIndex(syncTemplatesRepo())
  } catch {
    index = undefined
  }

  const stacks = Object.entries(index?.stacks ?? {})
  if (stacks.length > 0) {
    logger.log('')
    logger.log(bold('Starters'))
    const starterTable = createTable({ showHeader: true })
    starterTable.setHeaders(['Stack', 'Modules', 'Description'])
    for (const [id, meta] of stacks) {
      starterTable.addRow([id, (meta.modules ?? []).join(', ') || '—', meta.description ?? ''])
    }
    logger.log(starterTable.toString())
  }

  logger.log('')
  logger.log(dim('Use `create-elysia-stack create <name> --stack saas` to start with a SaaS stack.'))
}

export default handler
