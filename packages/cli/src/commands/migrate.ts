// ============================================================
// migrate command — generate and run database migrations
// ============================================================

import type { Toolbox } from '@visulima/cerebro'
import { createSpinner } from '@visulima/spinner'
import { bold } from '@visulima/colorize'
import { findProjectRoot } from '../utils/project.js'
import { readStackFile } from '../utils/stack.js'
import { fail, ok, step } from '../ui/banner.js'

async function handler({ logger }: Toolbox): Promise<void> {
  const projectRoot = findProjectRoot()
  if (!projectRoot) {
    logger.error(fail('No Elymono project found.'))
    process.exit(1)
  }

  const stack = readStackFile(projectRoot)
  logger.log(step(`Database: ${bold(stack?.database ?? 'unknown')}`))

  const hasDbPkg = await Bun.file(`${projectRoot}/packages/db/package.json`).exists()
  if (!hasDbPkg) {
    logger.error(fail('packages/db not found — this project has no generated database package yet.'))
    logger.error('Run `elymono gen` first.')
    process.exit(1)
  }

  const spinner = createSpinner('Generating migrations with drizzle-kit...').start()
  // drizzle-kit resolves drizzle-orm from its own working directory. Under
  // Bun workspaces the dependency lives in packages/db's node_modules, so
  // run it from there; drizzle.config.ts resolves its paths from the file.
  const gen = Bun.spawn(['bunx', 'drizzle-kit', 'generate', '--config', 'drizzle.config.ts'], {
    cwd: `${projectRoot}/packages/db`,
    stdio: ['inherit', 'pipe', 'pipe'],
  })
  const genOut = await new Response(gen.stderr).text()
  const genCode = await gen.exited
  if (genCode !== 0) {
    spinner.failed('drizzle-kit generate failed')
    if (genOut.trim()) logger.error(genOut.trimEnd())
    process.exit(genCode)
  }
  spinner.succeed('Migrations generated')

  const migrateEntry = ['apps/api/src/migrate.ts', 'packages/db/src/migrate.ts'].find((p) =>
    Bun.file(`${projectRoot}/${p}`).exists(),
  )
  if (!migrateEntry) {
    logger.log(ok('No migrate entry found; migrations generated in apps/api/drizzle'))
    return
  }

  const runSpinner = createSpinner('Running migrations...').start()
  const run = Bun.spawn(['bun', '--env-file', '.env', migrateEntry], {
    cwd: projectRoot,
    stdio: ['inherit', 'pipe', 'pipe'],
  })
  const runErr = await new Response(run.stderr).text()
  const runCode = await run.exited
  if (runCode === 0) runSpinner.succeed('Migrations applied')
  else {
    runSpinner.failed('Migration failed')
    if (runErr.trim()) logger.error(runErr.trimEnd())
    process.exit(runCode)
  }
}

export default handler
