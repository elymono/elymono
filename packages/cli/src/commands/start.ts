// ============================================================
// start command — start production server
// ============================================================

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { findProjectRoot } from '../utils/project.js'

async function handler({ argument, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()

  if (!projectRoot) {
    logger.error('No Elysia-Stack project found.')
    logger.error("Make sure you're in a project directory with package.json.")
    process.exit(1)
  }

  // Check for compiled binary first, then bundled JS
  const compiledPath = resolve(projectRoot, 'dist/app')
  const bundledPath = resolve(projectRoot, 'dist/app.js')
  const entryPoint = argument[0]

  let runTarget: string
  let isCompiled = false

  if (entryPoint) {
    runTarget = resolve(projectRoot, entryPoint)
  } else if (existsSync(compiledPath)) {
    runTarget = compiledPath
    isCompiled = true
  } else if (existsSync(bundledPath)) {
    runTarget = bundledPath
  } else {
    logger.error('No build output found in dist/.')
    logger.error('Run "elysia-stack build" first, or specify an entry point:')
    logger.error('  elysia-stack start src/app.ts')
    process.exit(1)
  }

  if (!existsSync(runTarget)) {
    logger.error(`'${runTarget}' not found.`)
    process.exit(1)
  }

  logger.log('[elysia-stack] Starting production server...')
  logger.log(`[elysia-stack] Target: ${isCompiled ? 'compiled binary' : 'bundled JS'}`)
  logger.log('')

  const cmd = isCompiled ? runTarget : 'bun'
  const cmdArgs = isCompiled ? [] : [runTarget]

  const proc = Bun.spawn([cmd, ...cmdArgs], {
    cwd: projectRoot,
    stdio: ['inherit', 'inherit', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: process.env.NODE_ENV ?? 'production',
    },
  })

  const exitCode = await proc.exited
  process.exit(exitCode)
}

export default handler

