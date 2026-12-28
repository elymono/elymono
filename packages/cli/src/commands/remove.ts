// ============================================================
// remove command — remove modules from the current project
// ============================================================

import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { findProjectRoot } from '../utils/project.js'
import { parseModuleList, readStackFile, writeStackFile } from '../utils/stack.js'
import { fail, ok } from '../ui/banner.js'

async function handler({ argument, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elysia-Stack project found.'))
    process.exit(1)
  }
  const stack = readStackFile(projectRoot)
  if (!stack) {
    logger.error(fail('No elysia.stack.json found in project root.'))
    process.exit(1)
  }

  const requested = parseModuleList(argument as unknown)
  if (requested.length === 0) {
    logger.error(fail('Specify at least one module to remove.'))
    process.exit(1)
  }

  for (const mod of requested) {
    if (!stack.modules.includes(mod)) {
      logger.error(fail(`Module '${mod}' is not installed.`))
      continue
    }
    const modDir = resolve(projectRoot, 'modules', mod)
    if (existsSync(modDir)) rmSync(modDir, { recursive: true, force: true })
    stack.modules = stack.modules.filter((m) => m !== mod)
    logger.log(ok(`Removed ${mod}`))
  }
  writeStackFile(projectRoot, stack)
}

export default handler
