// ============================================================
// add command — add modules to the current project
// ============================================================

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { createSpinner } from '@visulima/spinner'
import { bold, cyan } from '@visulima/colorize'
import { findProjectRoot } from '../utils/project.js'
import { parseModuleList, readStackFile, writeStackFile } from '../utils/stack.js'
import { fail, ok, step } from '../ui/banner.js'

async function handler({ argument, options, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elysia-Stack project found.'))
    logger.error("Make sure you're in a project directory with package.json.")
    process.exit(1)
  }

  const stack = readStackFile(projectRoot)
  if (!stack) {
    logger.error(fail('No elysia.stack.json found in project root.'))
    process.exit(1)
  }

  const requested = parseModuleList(argument as unknown)
  if (requested.length === 0) {
    logger.error(fail('Specify at least one module, e.g. "add auth tenancy".'))
    process.exit(1)
  }

  const added: string[] = []
  for (const mod of requested) {
    const modDir = resolve(projectRoot, 'modules', mod)
    if (existsSync(modDir) && !options.force) {
      logger.log(step(`${cyan(mod)} already installed (use --force to overwrite)`))
      continue
    }
    mkdirSync(modDir, { recursive: true })
    writeFileSync(
      resolve(modDir, 'module.json'),
      `${JSON.stringify({ name: mod, version: '0.1.0', title: mod, provides: [], requires: [], optional: [] }, null, 2)}\n`,
    )
    if (!stack.modules.includes(mod)) stack.modules.push(mod)
    added.push(mod)
  }

  if (added.length > 0) {
    writeStackFile(projectRoot, stack)
    for (const mod of added) logger.log(ok(`Added ${bold(mod)}`))
  }

  if (options.install !== false && added.length > 0) {
    const spinner = createSpinner('Installing dependencies...').start()
    const proc = Bun.spawn(['bun', 'install'], { cwd: projectRoot, stdio: ['inherit', 'pipe', 'pipe'] })
    const exitCode = await proc.exited
    if (exitCode === 0) spinner.succeed('Dependencies installed')
    else spinner.failed('bun install failed')
  }
}

export default handler
