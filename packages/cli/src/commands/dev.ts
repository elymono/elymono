// ============================================================
// dev command — start development server with hot reload
// ============================================================

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { findProjectRoot } from '../utils/project.js'
import { resolveEntry, DEFAULT_ENTRIES } from '../utils/entry.js'

async function handler({ argument, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()

  if (!projectRoot) {
    logger.error('No Elysia-Stack project found.')
    logger.error("Make sure you're in a project directory with package.json.")
    process.exit(1)
  }

  const entryPoint = resolveEntry(projectRoot, argument[0])

  if (!entryPoint) {
    logger.error('No entry point found.')
    logger.error(`Looked for: ${DEFAULT_ENTRIES.join(', ')}`)
    logger.error('Or specify one explicitly:')
    logger.error('  elysia-stack dev src/main.ts')
    process.exit(1)
  }

  const entryPath = resolve(projectRoot, entryPoint)

  if (!existsSync(entryPath)) {
    logger.error(`Entry point '${entryPoint}' not found.`)
    logger.error('Specify a different entry point:')
    logger.error('  elysia-stack dev src/main.ts')
    process.exit(1)
  }

  logger.log('[elysia-stack] Starting dev server...')
  logger.log(`[elysia-stack] Entry: ${entryPoint}`)
  logger.log('[elysia-stack] Watching for changes...')
  logger.log('')

  // Use Bun's built-in --watch mode
  const proc = Bun.spawn(['bun', '--watch', entryPoint], {
    cwd: projectRoot,
    stdio: ['inherit', 'inherit', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV ?? 'development',
    },
  })

  // Forward exit code
  const exitCode = await proc.exited
  process.exit(exitCode)
}

export default handler

