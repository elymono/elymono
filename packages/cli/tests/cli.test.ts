// ============================================================
// CLI Tests — Template System + Commands
// ============================================================

import { describe, test, expect, afterEach } from 'bun:test'
import { existsSync, rmSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const CLI_DIR = resolve(import.meta.dir, '..')
const CORE_DIR = resolve(CLI_DIR, '..', 'core')
// Templates live in the remote repo (Elysia-Stack/templates). Resolve the
// cache path the same way the CLI does; tests that need the filesystem will
// trigger the clone on first `listTemplates()`/`create`.
const TEMPLATES_DIR = process.env.ELYSIA_STACK_TEMPLATES_DIR
  ? resolve(process.env.ELYSIA_STACK_TEMPLATES_DIR)
  : resolve(process.env.XDG_CACHE_HOME ?? resolve(process.env.HOME ?? process.cwd(), '.cache'), 'elysia-stack', 'templates')
const BASE_TEMPLATE_DIR = join(TEMPLATES_DIR, 'templates', 'base')
const API_APP_DIR = join(BASE_TEMPLATE_DIR, 'apps', 'api')
const TEST_DIR_BASE = '/tmp/elysia-stack-cli-test'
let testCounter = 0

/** Directories created by this test run — the only paths cleanup may remove. */
const createdDirs: string[] = []

function getTestDir(): string {
  const dir = `${TEST_DIR_BASE}-${++testCounter}-${Date.now()}`
  createdDirs.push(dir)
  return dir
}

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop()!
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch { /* ignore */ }
  }
})

// ─── Template Registry Tests ────────────────────────────────

describe('template registry', () => {
  test('base template directory exists and contains required files', () => {
    const apiDir = API_APP_DIR
    expect(existsSync(apiDir)).toBe(true)
    expect(existsSync(join(apiDir, 'package.json'))).toBe(true)
    expect(existsSync(join(apiDir, 'tsconfig.json'))).toBe(true)
    expect(existsSync(join(apiDir, '.env.example'))).toBe(true)
    expect(existsSync(join(apiDir, '.gitignore'))).toBe(true)
    expect(existsSync(join(apiDir, 'src/index.ts'))).toBe(true)
    expect(existsSync(join(apiDir, 'src/app.ts'))).toBe(true)
    expect(existsSync(join(apiDir, 'src/config/schema.ts'))).toBe(true)
    expect(existsSync(join(apiDir, 'src/shared/di.ts'))).toBe(true)
    expect(existsSync(join(apiDir, 'src/modules/hello/index.ts'))).toBe(true)
    expect(existsSync(join(apiDir, 'src/modules/hello/hello.service.ts'))).toBe(true)
    expect(existsSync(join(apiDir, 'src/modules/hello/hello.routes.ts'))).toBe(true)
    expect(existsSync(join(apiDir, 'config/default.ts'))).toBe(true)
  })

  test('template package.json uses ^0.1.0 for @elysia-stack and exact third-party versions', () => {
    const pkg = JSON.parse(readFileSync(join(BASE_TEMPLATE_DIR, 'package.json'), 'utf-8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    for (const [key, version] of Object.entries(deps)) {
      if (key.startsWith('@elysia-stack/')) expect(version).toBe('^0.1.0')
      else {
        expect(version).not.toContain('^')
        expect(version).not.toContain('~')
        expect(version).not.toBe('latest')
      }
      expect(version).not.toContain('file:')
    }
  })

  test('template source files contain no any keyword', () => {
    function walk(dir: string): void {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name)
        if (entry.isDirectory()) {
          walk(fullPath)
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
          const content = readFileSync(fullPath, 'utf-8')
          // Check for type assertions with `any`
          expect(content).not.toMatch(/:\s*any\b/)
          expect(content).not.toMatch(/as\s+any\b/)
          expect(content).not.toMatch(/<any>/)
        }
      }
    }
    walk(BASE_TEMPLATE_DIR)
  })

  test('template source files use ESM imports only (no require)', () => {
    function walk(dir: string): void {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name)
        if (entry.isDirectory()) {
          walk(fullPath)
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
          const content = readFileSync(fullPath, 'utf-8')
          expect(content).not.toContain('require(')
        }
      }
    }
    walk(BASE_TEMPLATE_DIR)
  })
})

// ─── Create Command Tests ───────────────────────────────────

describe('create command', () => {
  test('creates project with correct structure', async () => {
    const dir = getTestDir()
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(0)

    expect(existsSync(join(dir, 'package.json'))).toBe(true)
    expect(existsSync(join(dir, 'tsconfig.base.json'))).toBe(true)
    expect(existsSync(join(dir, '.gitignore'))).toBe(true)
    expect(existsSync(join(dir, 'apps/api/src/app.ts'))).toBe(true)
    expect(existsSync(join(dir, 'apps/api/src/modules/hello/index.ts'))).toBe(true)
    expect(existsSync(join(dir, 'apps/api/config/default.ts'))).toBe(true)
    expect(existsSync(join(dir, 'apps/web/src'))).toBe(true)
    expect(existsSync(join(dir, 'packages/db/package.json'))).toBe(true)
    expect(existsSync(join(dir, 'deploy/compose.yaml'))).toBe(true)
  })

  test('replaces __PROJECT_NAME__ in package.json', async () => {
    const dir = getTestDir()
    const name = 'my-test-project'
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', name, '--dir', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(0)

    const pkgContent = readFileSync(join(dir, 'package.json'), 'utf-8')
    expect(pkgContent).toContain(`"${name}"`)
    expect(pkgContent).not.toContain('__PROJECT_NAME__')

    // Verify valid JSON
    const pkg = JSON.parse(pkgContent) as Record<string, unknown>
    expect(pkg.name).toBe(name)
  })

  test('generates valid package.json with exact versions', async () => {
    const dir = getTestDir()
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    await proc.exited

    const pkg = JSON.parse(readFileSync(join(dir, 'apps/api/package.json'), 'utf-8')) as {
      type: string
      private: boolean
      dependencies: Record<string, string>
    }
    expect(pkg.type).toBe('module')
    expect(pkg.private).toBe(true)
    expect(pkg.dependencies['@elysia-stack/core']).toBe('^0.1.0')
    expect(pkg.dependencies['elysia']).toBeDefined()
    for (const [key, version] of Object.entries(pkg.dependencies)) {
      if (key.startsWith('@elysia-stack/')) expect(version).toMatch(/^\^/)
      else expect(version).not.toMatch(/^[\^~]/)
      expect(version).not.toBe('latest')
    }
  })

  test('copies hidden files (.env.example, .gitignore)', async () => {
    const dir = getTestDir()
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    await proc.exited

    expect(existsSync(join(dir, 'apps/api/.env.example'))).toBe(true)
    expect(existsSync(join(dir, 'apps/api/.gitignore'))).toBe(true)
    expect(existsSync(join(dir, '.gitignore'))).toBe(true)
  })

  test('nested directories are preserved', async () => {
    const dir = getTestDir()
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    await proc.exited

    expect(existsSync(join(dir, 'apps/api/src/modules/hello/index.ts'))).toBe(true)
    expect(existsSync(join(dir, 'apps/api/config/default.ts'))).toBe(true)
  })

  test('fails when directory already exists and is non-empty', async () => {
    const dir = getTestDir()
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'existing-file.txt'), 'content')

    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(1)
  })

  test('allows creation in empty existing directory', async () => {
    const dir = getTestDir()
    mkdirSync(dir, { recursive: true })

    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(0)
    expect(existsSync(join(dir, 'package.json'))).toBe(true)
  })

  test('fails without project name', async () => {
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(1)
  })

  test('rejects paths with ..', async () => {
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', '../bad-name', '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(1)
  })

  test('unknown template exits with error', async () => {
    const dir = getTestDir()
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--template', 'nonexistent', '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(1)
  })

  test('--template base works explicitly', async () => {
    const dir = getTestDir()
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--template', 'base', '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(0)
    expect(existsSync(join(dir, 'package.json'))).toBe(true)
  })
})

// ─── CLI Help and Version ───────────────────────────────────

describe('CLI help and version', () => {
  test('--help shows usage', async () => {
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', '--help'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const stdout = await new Response(proc.stdout).text()
    expect(stdout).toContain('create-elysia-stack')
    expect(stdout).toContain('create')
    expect(stdout).toContain('dev')
    expect(stdout).toContain('build')
    expect(stdout).toContain('start')
  })

  test('--version shows version', async () => {
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', '--version'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const stdout = await new Response(proc.stdout).text()
    const pkg = JSON.parse(readFileSync(join(CLI_DIR, 'package.json'), 'utf-8')) as { version: string }
    expect(stdout).toContain(pkg.version)
  })

  test('unknown command exits with error', async () => {
    const proc = Bun.spawn(
      ['bun', 'src/cli.ts', 'nonexistent'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const exitCode = await proc.exited
    expect(exitCode).toBe(1)
  })
})

// ─── Generated Project Type-Check ───────────────────────────

describe('generated project type-checks', () => {
  test('created project passes tsc --noEmit', async () => {
    const dir = getTestDir()

    // Create project
    const createProc = Bun.spawn(
      ['bun', 'src/cli.ts', 'create', dir, '--no-install'],
      { cwd: CLI_DIR, stdio: ['pipe', 'pipe', 'pipe'] },
    )
    const createExit = await createProc.exited
    expect(createExit).toBe(0)

    // Link core for local resolution (core lives in apps/api/package.json)
    const pkgPath = join(dir, 'apps/api/package.json')
    let pkgContent = readFileSync(pkgPath, 'utf-8')
    const pkg = JSON.parse(pkgContent) as { dependencies: Record<string, string> }
    const coreVersion = pkg.dependencies['@elysia-stack/core']!
    pkgContent = pkgContent.replace(
      `"@elysia-stack/core": "${coreVersion}"`,
      `"@elysia-stack/core": "file:${CORE_DIR}"`,
    )
    writeFileSync(pkgPath, pkgContent)

    // Install
    const installProc = Bun.spawn(['bun', 'install'], {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const installExit = await installProc.exited
    expect(installExit).toBe(0)

    // Type check
    const proc = Bun.spawn(['bun', 'x', 'tsc', '--noEmit'], {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const exitCode = await proc.exited
    expect(exitCode).toBe(0)
  }, { timeout: 30000 })
})
