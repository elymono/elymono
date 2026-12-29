// ============================================================
// dev command — start development server with hot reload
// ============================================================

import { existsSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { bold, cyan, dim } from '@visulima/colorize'
import { findProjectRoot } from '../utils/project.js'
import { resolveEntry, DEFAULT_ENTRIES } from '../utils/entry.js'
import { banner, fail, step } from '../ui/banner.js'

const API_ENTRIES = ['apps/api/src/index.ts'] as const

function resolveApiEntry(projectRoot: string): string | undefined {
  for (const candidate of API_ENTRIES) {
    if (existsSync(resolve(projectRoot, candidate))) return candidate
  }
  return undefined
}

async function handler({ argument, logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elymono project found.'))
    logger.error("Make sure you're in a project directory with package.json.")
    process.exit(1)
  }

  const explicit = argument[0] as string | undefined
  const entryPoint = explicit ?? resolveApiEntry(projectRoot) ?? resolveEntry(projectRoot)

  if (!entryPoint) {
    logger.error(fail('No entry point found.'))
    logger.error(`Looked for: ${API_ENTRIES.join(', ')}, ${DEFAULT_ENTRIES.join(', ')}`)
    logger.error('Or specify one explicitly:')
    logger.error('  elymono dev src/main.ts')
    process.exit(1)
  }

  if (!existsSync(resolve(projectRoot, entryPoint))) {
    logger.error(fail(`Entry point '${entryPoint}' not found.`))
    process.exit(1)
  }

  console.log(banner((await Bun.file(new URL('../../package.json', import.meta.url)).json() as { version?: string }).version))
  console.log('')
  console.log(step(`Entry: ${bold(entryPoint)}`))
  console.log(step(`Root:  ${dim(projectRoot)}`))

  const env = { ...process.env, NODE_ENV: process.env.NODE_ENV ?? 'development' }

  // Multiservice projects (apps/web present) start both api and web.
  const hasWeb = existsSync(resolve(projectRoot, 'apps', 'web', 'package.json'))
  const procs: Array<{ child: ReturnType<typeof spawn>; name: string }> = []

  // Resolve the entry against the project root; the child runs from the app
  // directory (so relative config paths like `./config` resolve) and would
  // otherwise look for a project-relative path inside apps/api.
  const apiEntryPath = resolve(projectRoot, entryPoint)
  const api = spawn('bun', ['--watch', apiEntryPath], {
    cwd: resolve(projectRoot, entryPoint.includes('apps/api') ? 'apps/api' : '.'),
    stdio: 'inherit',
    env,
  })
  procs.push({ child: api, name: 'api' })

  if (hasWeb) {
    const web = spawn('bun', ['run', 'dev'], {
      cwd: resolve(projectRoot, 'apps', 'web'),
      stdio: 'inherit',
      env: { ...env, PORT: process.env.WEB_PORT ?? '3100' },
    })
    procs.push({ child: web, name: 'web' })
    logger.log(step(`Web:   ${cyan('http://localhost:3100')}`))
  }

  const shutdown = (): void => {
    for (const { child } of procs) child.kill()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  // Exit when the first process dies
  const exitCode = await new Promise<number>((resolveExit) => {
    for (const { child } of procs) child.on('exit', (code) => resolveExit(code ?? 1))
  })
  process.exit(exitCode)
}

export default handler
