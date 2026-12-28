// ============================================================
// start command — start production server
// ============================================================

import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { findProjectRoot } from '../utils/project.js'

/**
 * Build outputs live in dist/ under the entry's basename: `bun build
 * src/index.ts` emits `dist/index.js`. `--compile` emits `dist/app`.
 */
function findBuildOutput(projectRoot: string): { path: string; compiled: boolean } | undefined {
  const distDir = resolve(projectRoot, 'dist')
  if (!existsSync(distDir)) return undefined

  const compiled = resolve(distDir, 'app')
  if (existsSync(compiled)) return { path: compiled, compiled: true }

  const candidates = ['index.js', 'app.js', 'main.js', 'server.js']
  for (const name of candidates) {
    const path = resolve(distDir, name)
    if (existsSync(path)) return { path, compiled: false }
  }

  // Any other single bundled .js in dist/ (entry with a custom name).
  const jsFiles = readdirSync(distDir).filter((f) => f.endsWith('.js'))
  if (jsFiles.length === 1) {
    return { path: resolve(distDir, jsFiles[0]!), compiled: false }
  }

  return undefined
}

async function handler({ argument, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()

  if (!projectRoot) {
    logger.error('No Elysia-Stack project found.')
    logger.error("Make sure you're in a project directory with package.json.")
    process.exit(1)
  }

  // Check for compiled binary first, then bundled JS
  const entryPoint = argument[0]

  let runTarget: string
  let isCompiled = false

  if (entryPoint) {
    runTarget = resolve(projectRoot, entryPoint)
  } else {
    const output = findBuildOutput(projectRoot)
    if (!output) {
      logger.error('No build output found in dist/.')
      logger.error('Run "elysia-stack build" first, or specify an entry point:')
      logger.error('  elysia-stack start src/index.ts')
      process.exit(1)
    }
    runTarget = output.path
    isCompiled = output.compiled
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

