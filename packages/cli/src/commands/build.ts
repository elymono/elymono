// ============================================================
// build command — build for production
// ============================================================

import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { findProjectRoot } from '../utils/project.js'
import { resolveEntry, DEFAULT_ENTRIES } from '../utils/entry.js'

async function handler({ argument, options, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()

  if (!projectRoot) {
    logger.error('No Elymono project found.')
    logger.error("Make sure you're in a project directory with package.json.")
    process.exit(1)
  }

  const entryPoint = resolveEntry(projectRoot, argument[0])

  if (!entryPoint) {
    logger.error('No entry point found.')
    logger.error(`Looked for: ${DEFAULT_ENTRIES.join(', ')}`)
    logger.error('Or specify one explicitly:')
    logger.error('  elymono build src/main.ts')
    process.exit(1)
  }

  const entryPath = resolve(projectRoot, entryPoint)
  const outDir = resolve(projectRoot, 'dist')

  if (!existsSync(entryPath)) {
    logger.error(`Entry point '${entryPoint}' not found.`)
    process.exit(1)
  }

  const compile = options.compile === true

  logger.log('[elymono] Building for production...')
  logger.log(`[elymono] Entry: ${entryPoint}`)
  logger.log('[elymono] Output: dist/')
  if (compile) {
    logger.log('[elymono] Mode: standalone executable')
  }
  logger.log('')

  mkdirSync(outDir, { recursive: true })

  const bunArgs: string[] = ['build', entryPoint]

  if (compile) {
    bunArgs.push('--compile')
    bunArgs.push(`--outfile=${resolve(outDir, 'app')}`)
  } else {
    bunArgs.push('--outdir=dist')
    bunArgs.push('--target=bun')
  }

  bunArgs.push('--production')

  const proc = Bun.spawn(['bun', ...bunArgs], {
    cwd: projectRoot,
    stdio: ['inherit', 'inherit', 'inherit'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
    },
  })

  const exitCode = await proc.exited

  if (exitCode === 0) {
    logger.log('')
    logger.log('[elymono] Build successful!')
    if (compile) {
      logger.log('[elymono] Run: ./dist/app')
    } else {
      logger.log('[elymono] Run: elymono start')
    }
  } else {
    logger.error(`[elymono] Build failed with exit code ${exitCode}`)
    process.exit(exitCode)
  }
}

export default handler

