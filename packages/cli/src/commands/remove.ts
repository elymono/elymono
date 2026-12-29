// ============================================================
// remove command — remove modules from the current project
// ============================================================

import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { findProjectRoot } from '../utils/project.js'
import { parseModuleList, readStackFile, writeStackFile } from '../utils/stack.js'
import { readModuleManifest } from '../registry/modules.js'
import { removeModuleRoutes } from '../utils/routes.js'
import { fail, ok } from '../ui/banner.js'

async function handler({ argument, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elymono project found.'))
    process.exit(1)
  }
  const stack = readStackFile(projectRoot)
  if (!stack) {
    logger.error(fail('No elymono.stack.json found in project root.'))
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

    // Refuse to remove a module another installed module depends on.
    const dependents = stack.modules.filter((other) => {
      if (other === mod) return false
      const dir = resolve(projectRoot, 'modules', other)
      if (!existsSync(dir)) return false
      try {
        const manifest = readModuleManifest(dir)
        return (manifest.requires ?? []).includes(mod)
      } catch {
        return false
      }
    })
    if (dependents.length > 0) {
      logger.error(fail(`Module '${mod}' is required by: ${dependents.join(', ')}. Remove those first.`))
      continue
    }

    const modDir = resolve(projectRoot, 'modules', mod)
    if (existsSync(modDir)) {
      try {
        removeModuleRoutes(projectRoot, readModuleManifest(modDir))
      } catch {
        /* manifest unreadable — still remove the module dir */
      }
      rmSync(modDir, { recursive: true, force: true })
    }
    stack.modules = stack.modules.filter((m) => m !== mod)
    if (stack.installed) {
      stack.installed = stack.installed.filter((m) => m.id !== mod)
    }
    logger.log(ok(`Removed ${mod}`))
  }
  writeStackFile(projectRoot, stack)
}

export default handler
