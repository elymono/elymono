#!/usr/bin/env bun
// ============================================================
// create-elysia-stack CLI — create, add, remove, deploy
// ============================================================

import { Cerebro } from '@visulima/cerebro'
import versionCommand from '@visulima/cerebro/command/version'
import { createTable } from '@visulima/tabular'
import { listTemplates } from './templates/registry.js'
import { banner } from './ui/banner.js'

const pkg = await Bun.file(new URL('../package.json', import.meta.url)).json() as { name: string; version: string }

const cli = new Cerebro('create-elysia-stack', {
  packageName: pkg.name,
  packageVersion: pkg.version,
})

cli.addCommand(versionCommand)

cli.addCommand({
  name: 'create',
  description: 'Create a new Elysia-Stack project',
  argument: {
    name: 'name',
    type: String,
    required: true,
    description: 'Project name',
  },
  options: [
    {
      name: 'template',
      alias: 't',
      type: String,
      description: 'Template id (default: base)',
    },
    {
      name: 'stack',
      alias: 's',
      type: String,
      description: 'Starter stack: api | saas (default: api)',
    },
    {
      name: 'database',
      alias: 'd',
      type: String,
      description: 'Database: sqlite | postgres | mysql (default: sqlite)',
    },
    {
      name: 'modules',
      type: String,
      description: 'Comma-separated module names to include',
    },
    {
      name: 'dir',
      type: String,
      description: 'Target directory (default: <name>)',
    },
    {
      name: 'no-install',
      type: Boolean,
      description: 'Skip installing dependencies',
    },
    {
      name: 'yes',
      alias: 'y',
      type: Boolean,
      description: 'Accept defaults (non-interactive)',
    },
  ],
  loader: () => import('./commands/create.js'),
})

cli.addCommand({
  name: 'add',
  description: 'Add one or more modules to the current project',
  argument: {
    name: 'modules',
    type: String,
    required: true,
    description: 'Module names (comma-separated or repeated)',
  },
  options: [
    {
      name: 'force',
      type: Boolean,
      description: 'Overwrite an already-installed module',
    },
    {
      name: 'no-install',
      type: Boolean,
      description: 'Do not run bun install after adding',
    },
  ],
  loader: () => import('./commands/add.js'),
})

cli.addCommand({
  name: 'remove',
  description: 'Remove one or more modules from the current project',
  argument: {
    name: 'modules',
    type: String,
    required: true,
    description: 'Module names',
  },
  loader: () => import('./commands/remove.js'),
})

cli.addCommand({
  name: 'status',
  description: 'Show project info, installed modules and stack selection',
  loader: () => import('./commands/status.js'),
})

cli.addCommand({
  name: 'dev',
  description: 'Start development server with hot reload',
  argument: {
    name: 'entry',
    type: String,
    description: 'Entry point (default: apps/api/src/index.ts or src/index.ts)',
  },
  loader: () => import('./commands/dev.js'),
})

cli.addCommand({
  name: 'build',
  description: 'Build for production',
  argument: {
    name: 'entry',
    type: String,
    description: 'Entry point (default: apps/api/src/index.ts or src/index.ts)',
  },
  options: [
    {
      name: 'compile',
      type: Boolean,
      description: 'Build a standalone executable',
    },
  ],
  loader: () => import('./commands/build.js'),
})

cli.addCommand({
  name: 'start',
  description: 'Start production server',
  argument: {
    name: 'entry',
    type: String,
    description: 'Entry point (default: dist/app or dist/app.js)',
  },
  loader: () => import('./commands/start.js'),
})

cli.addCommand({
  name: 'gen',
  description: 'Regenerate derived files (modules.gen.ts, .env.example)',
  options: [
    {
      name: 'check',
      type: Boolean,
      description: 'Verify generated files are up to date',
    },
  ],
  loader: () => import('./commands/gen.js'),
})

cli.addCommand({
  name: 'migrate',
  description: 'Generate and run database migrations',
  loader: () => import('./commands/migrate.js'),
})

cli.addCommand({
  name: 'doctor',
  description: 'Check project health and stack configuration',
  loader: () => import('./commands/doctor.js'),
})

cli.addCommand({
  name: 'list',
  description: 'List available templates, stacks and modules',
  options: [
    {
      name: 'registry',
      type: String,
      description: 'Registry name (default: default)',
    },
  ],
  loader: () => import('./commands/list.js'),
})

if (process.argv.includes('--version') || process.argv.includes('-V')) {
  console.log(pkg.version)
  process.exit(0)
}

if (process.argv.length <= 2) {
  console.log(banner(pkg.version))
  console.log('')
}

await cli.run()
