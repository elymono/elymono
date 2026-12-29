// ============================================================
// add command — install module packages from the registry
// ============================================================

import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Toolbox } from '@visulima/cerebro'
import { createSpinner } from '@visulima/spinner'
import { bold, cyan } from '@visulima/colorize'
import { resolve } from 'node:path'
import { findProjectRoot } from '../utils/project.js'
import { parseModuleList, readStackFile } from '../utils/stack.js'
import { installModule } from '../registry/install.js'
import { readRegistryIndex } from '../registry/modules.js'
import { fail, ok, step } from '../ui/banner.js'

/** The CLI commands directory — used to run subcommands without going through PATH. */
const COMMANDS_DIR = dirname(fileURLToPath(import.meta.url))

async function handler({ argument, options, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elymono project found.'))
    logger.error("Make sure you're in a project directory with package.json.")
    process.exit(1)
  }

  const stack = readStackFile(projectRoot)
  if (!stack) {
    logger.error(fail('No elymono.stack.json found in project root.'))
    process.exit(1)
  }

  const requested = parseModuleList(argument as unknown)
  if (requested.length === 0) {
    logger.error(fail('Specify at least one module, e.g. "add auth tenancy".'))
    process.exit(1)
  }

  // Fail early with a helpful list when a module is unknown.
  const registry = stack.registries.default ?? 'https://elymono.dev/r'
  let available: string[] = []
  try {
    available = (readRegistryIndex(registry).modules ?? []).map((m) => m.id)
  } catch {
    available = []
  }
  const unknown = requested.filter((id) => !available.includes(id))
  if (unknown.length > 0 && !options.force) {
    logger.error(fail(`Unknown module(s): ${unknown.join(', ')}`))
    if (available.length > 0) {
      logger.error(`Available modules: ${available.join(', ')}`)
    } else {
      logger.error(`Registry '${registry}' has no modules.`)
    }
    process.exit(1)
  }

  const added: string[] = []
  for (const mod of requested) {
    try {
      const result = installModule(projectRoot, stack, mod, { force: options.force === true })
      if (result.status === 'installed') {
        logger.log(ok(`Added ${bold(mod)}${result.version ? ` ${result.version}` : ''}`))
        added.push(mod)
      } else if (result.status === 'skipped') {
        logger.log(step(`${cyan(mod)} already installed (use --force to overwrite)`))
      } else {
        logger.error(fail(result.reason ?? `Could not add ${mod}`))
      }
    } catch (err) {
      logger.error(fail((err as Error).message))
      process.exit(1)
    }
  }

  if (added.length > 0) {
    // Refresh generated indexes + env example for the new modules.
    const gen = Bun.spawn([process.execPath, resolve(COMMANDS_DIR, '..', 'cli.ts'), 'gen'], {
      cwd: projectRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await gen.exited

    if (options.install !== false) {
      const spinner = createSpinner('Installing dependencies...').start()
      const proc = Bun.spawn(['bun', 'install'], { cwd: projectRoot, stdio: ['inherit', 'pipe', 'pipe'] })
      const exitCode = await proc.exited
      if (exitCode === 0) spinner.succeed('Dependencies installed')
      else spinner.failed('bun install failed')
    }
  }
}

export default handler
