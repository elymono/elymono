// ============================================================
// status command — show project selection and modules
// ============================================================

import type { Toolbox } from '@visulima/cerebro'
import { createTable } from '@visulima/tabular'
import { bold } from '@visulima/colorize'
import { findProjectRoot } from '../utils/project.js'
import { readStackFile } from '../utils/stack.js'
import { fail, banner } from '../ui/banner.js'

async function handler({ logger }: Toolbox): Promise<void> {
  const version = (await Bun.file(new URL('../../package.json', import.meta.url)).json() as { version?: string }).version ?? ''
  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elysia-Stack project found.'))
    process.exit(1)
  }

  logger.log(banner(version))
  logger.log('')

  const stack = readStackFile(projectRoot)
  if (!stack) {
    logger.log(`Project root: ${projectRoot}`)
    logger.log('No elysia.stack.json found — this project has no stack selection yet.')
    return
  }

  const table = createTable({ showHeader: false })
  table.addRow([bold('Project'), stack.name])
  table.addRow([bold('Root'), projectRoot])
  table.addRow([bold('Stack'), stack.stack])
  table.addRow([bold('Database'), stack.database])
  table.addRow([bold('Modules'), stack.modules.length > 0 ? stack.modules.join(', ') : '—'])
  const providers = Object.entries(stack.providers).map(([slot, name]) => `${slot}: ${name}`)
  table.addRow([bold('Providers'), providers.length > 0 ? providers.join(', ') : '—'])
  logger.log(table.toString())
}

export default handler
