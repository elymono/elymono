// ============================================================
// doctor command — check project health and stack configuration
// ============================================================

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Toolbox } from '@visulima/cerebro'
import { bold } from '@visulima/colorize'
import { findProjectRoot } from '../utils/project.js'
import { readStackFile } from '../utils/stack.js'
import { banner, fail, ok, warn } from '../ui/banner.js'

async function handler({ logger }: Toolbox): Promise<void> {
  const version = (await Bun.file(new URL('../../package.json', import.meta.url)).json() as { version?: string }).version ?? ''
  logger.log(banner(version))
  logger.log('')

  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elysia-Stack project found.'))
    process.exit(1)
  }

  const checks: Array<[string, boolean, string]> = []

  const hasStackFile = existsSync(resolve(projectRoot, 'elysia.stack.json'))
  checks.push(['stack file', hasStackFile, hasStackFile ? 'elysia.stack.json present' : 'elysia.stack.json missing'])

  const stack = readStackFile(projectRoot)
  if (stack) {
    checks.push(['database', ['sqlite', 'postgres', 'mysql'].includes(stack.database), `database: ${stack.database}`])
    const stacked = stack.modules.filter((m) => existsSync(resolve(projectRoot, 'modules', m)))
    checks.push([
      'modules',
      stacked.length === stack.modules.length,
      stacked.length === stack.modules.length
        ? `${stacked.length} module(s) installed`
        : `missing module dir(s): ${stack.modules.filter((m) => !stacked.includes(m)).join(', ')}`,
    ])
    for (const mod of stack.modules) {
      const modDir = resolve(projectRoot, 'modules', mod)
      const manifest = resolve(modDir, 'module.json')
      if (!existsSync(manifest)) {
        checks.push([`module ${mod}`, false, `module.json missing`])
        continue
      }
      try {
        const json = JSON.parse(readFileSync(manifest, 'utf-8')) as { name?: string; version?: string }
        checks.push([`module ${mod}`, json.name === mod, `${json.name ?? '?'}@${json.version ?? '?'}`])
      } catch {
        checks.push([`module ${mod}`, false, 'module.json is not valid JSON'])
      }
    }
  }

  const apiDir = resolve(projectRoot, 'apps', 'api')
  checks.push(['apps/api', existsSync(apiDir), existsSync(apiDir) ? 'present' : 'missing'])
  const webDir = resolve(projectRoot, 'apps', 'web')
  checks.push(['apps/web', existsSync(webDir), existsSync(webDir) ? 'present' : 'missing'])
  const envExample = resolve(projectRoot, '.env.example')
  checks.push(['.env.example', existsSync(envExample), existsSync(envExample) ? 'present' : 'missing'])

  let failed = 0
  for (const [name, passed, detail] of checks) {
    if (passed) logger.log(ok(`${bold(name)}: ${detail}`))
    else {
      failed++
      logger.log(warn(`${bold(name)}: ${detail}`))
    }
  }

  logger.log('')
  if (failed === 0) logger.log(ok('All checks passed'))
  else logger.log(warn(`${failed} check(s) need attention`))
}

export default handler
