#!/usr/bin/env bun
// ============================================================
// version-bump — SemVer 版本 + 日期 build metadata
// ============================================================
//
// 格式：MAJOR.MINOR.PATCH+YYYY.M.D（UTC 当天）
// 例：0.1.0+2026.12.28
//
// 用法：
//   bun scripts/version-bump.ts             # 只打印将写入的版本
//   bun scripts/version-bump.ts --write     # 写入各包 package.json 与 versions.json
//   bun scripts/version-bump.ts --minor     # 次版本 +1（默认：patch +1）
//   bun scripts/version-bump.ts --major     # 主版本 +1
//   bun scripts/version-bump.ts --init      # 从 0.1.0 开始（不递增）
//
// 规则：
//   - 所有官方包同一版本号（多包对齐）
//   - build metadata（+日期）不参与 SemVer 比较，用户写 `^0.1.0` 即可匹配
//   - peerDependencies 里对官方包的范围统一写成 `^<major>.<minor>.0`

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..')
const SCOPE = '@elymono'
/** 发布时按依赖顺序 */
const PUBLISH_ORDER = ['core', 'schema', 'logger', 'auth', 'database', 'worker', 'cli']
/** private 包不发布，但版本号跟着走 */
const ALL_PACKAGES = [...PUBLISH_ORDER, 'tsconfig']

function todayUtc(): string {
  const d = new Date()
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf-8')) as T
}

/** 只改 version 字段，保留文件其它排版（含单行数组） */
function patchVersionLine(path: string, version: string): void {
  writeFileSync(path, readFileSync(path, 'utf-8').replace(/(\"version\"\s*:\s*\")[^\"]*(\")/, `$1${version}$2`))
}

/** 解析 MAJOR.MINOR.PATCH(+build)? */
function parseSemVer(v: string): [number, number, number] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:\+.*)?$/.exec(v.trim())
  if (!m) return null
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function baseVersion(): [number, number, number] {
  const versionsPath = join(ROOT, 'versions.json')
  if (existsSync(versionsPath)) {
    const raw = readJson<{ version?: string }>(versionsPath).version
    const p = raw ? parseSemVer(raw) : null
    if (p) return p
  }
  for (const name of ALL_PACKAGES) {
    const pkgPath = join(ROOT, 'packages', name, 'package.json')
    if (!existsSync(pkgPath)) continue
    const raw = readJson<{ version?: string }>(pkgPath).version
    const p = raw ? parseSemVer(raw) : null
    if (p) return p
  }
  return [0, 1, 0]
}

function main(): void {
  const write = process.argv.includes('--write')
  const init = process.argv.includes('--init')
  const major = process.argv.includes('--major')
  const minor = process.argv.includes('--minor')
  const date = todayUtc()

  let [maj, min, pat] = baseVersion()
  if (init) {
    ;[maj, min, pat] = [0, 1, 0]
  } else if (major) {
    ;[maj, min, pat] = [maj + 1, 0, 0]
  } else if (minor) {
    ;[maj, min, pat] = [maj, min + 1, 0]
  } else {
    pat += 1
  }

  const next = `${maj}.${min}.${pat}+${date}`
  const range = `^${maj}.${min}.0`

  console.log(`next version: ${next}`)
  console.log(`peer range  : ${range}`)

  if (!write) return

  for (const name of ALL_PACKAGES) {
    const pkgPath = join(ROOT, 'packages', name, 'package.json')
    if (!existsSync(pkgPath)) continue
    patchVersionLine(pkgPath, next)

    const pkg = readJson<Record<string, unknown>>(pkgPath)
    const peers = pkg.peerDependencies as Record<string, string> | undefined
    if (peers) {
      let changed = false
      for (const dep of Object.keys(peers)) {
        if (dep.startsWith(`${SCOPE}/`)) {
          peers[dep] = range
          changed = true
        }
      }
      if (changed) writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`)
    }
  }

  const versionsPath = join(ROOT, 'versions.json')
  if (existsSync(versionsPath)) {
    const versions = readJson<Record<string, unknown>>(versionsPath)
    versions.version = next
    writeFileSync(versionsPath, `${JSON.stringify(versions, null, 2)}\n`)
  }

  console.log(`wrote ${next} to ${ALL_PACKAGES.length} packages + versions.json`)
}

main()
