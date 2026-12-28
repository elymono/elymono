#!/usr/bin/env bun
// ============================================================
// Elysia-Stack CLI — create, dev, build, start
// ============================================================

import { Cerebro } from '@visulima/cerebro'
import versionCommand from '@visulima/cerebro/command/version'
import { createTable } from '@visulima/tabular'
import { listTemplates } from './templates/registry.js'

const pkg = await Bun.file(new URL('../package.json', import.meta.url)).json() as { name: string; version: string }

const cli = new Cerebro('elysia-stack', {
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
      description: 'Template id (default: api)',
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
  name: 'dev',
  description: 'Start development server with hot reload',
  argument: {
    name: 'entry',
    type: String,
    description: 'Entry point (default: src/index.ts)',
  },
  loader: () => import('./commands/dev.js'),
})

cli.addCommand({
  name: 'build',
  description: 'Build for production',
  argument: {
    name: 'entry',
    type: String,
    description: 'Entry point (default: src/index.ts)',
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
  name: 'list',
  description: 'List available templates',
  execute: ({ logger }) => {
    const table = createTable({ showHeader: true })
    table.setHeaders(['ID', 'Name', 'Description'])
    for (const template of listTemplates()) {
      table.addRow([template.id, template.name, template.description])
    }
    logger.log(table.toString())
  },
})

await cli.run()
