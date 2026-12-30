#!/usr/bin/env bun
// ============================================================
// publish — 按依赖顺序发布 @elymono/*（自动带 --tag latest）
// ============================================================
//
// 用法：
//   bun scripts/publish.ts --dry-run     # 只打印将执行的命令
//   bun scripts/publish.ts               # 实际发布
//
// 前提：先 `bun scripts/version-bump.ts --write` 把各包版本写成 MAJOR.MINOR.PATCH+YYYY.M.D。
// 版本号是正常 SemVer（build metadata 不参与比较），统一加 `--tag latest` 确保发布为 latest。

import { readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..')
/** 发布时按依赖顺序 */
const PUBLISH_ORDER = ['core', 'schema', 'logger', 'auth', 'database', 'worker', 'cli']

function main(): void {
  const dryRun = process.argv.includes('--dry-run')
  const failures: string[] = []

  for (const name of PUBLISH_ORDER) {
    const pkgPath = join(ROOT, 'packages', name, 'package.json')
    if (!existsSync(pkgPath)) continue
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as { name: string; version: string }

    const cmd = ['bun', 'publish', '--access', 'public', '--tag', 'latest']
    console.log(`${dryRun ? '[dry] ' : ''}${pkg.name}@${pkg.version}: ${cmd.join(' ')}`)

    if (dryRun) continue

    const proc = Bun.spawnSync(cmd, {
      cwd: join(ROOT, 'packages', name),
      stdio: ['inherit', 'inherit', 'inherit'],
    })
    if (proc.exitCode !== 0) {
      failures.push(`${pkg.name}@${pkg.version}`)
    }
  }

  if (failures.length > 0) {
    console.error(`\nFailed to publish: ${failures.join(', ')}`)
    process.exit(1)
  }
}

main()
