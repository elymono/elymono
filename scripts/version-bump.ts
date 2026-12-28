#!/usr/bin/env bun
// ============================================================
// version-bump — 计算当天下一次发布版本（YYYY.M.D-N）
// ============================================================
//
// 用法：
//   bun scripts/version-bump.ts            # 只打印下一个版本
//   bun scripts/version-bump.ts --write    # 写入各包 package.json、versions.json、peer 依赖
//
// 规则：
//   - 日期部分取 UTC 当天：YYYY.M.D（月、日不补零）
//   - N 为「当天第几次发布」，从 1 开始；N 由当天已发布的版本推导
//   - 已发布版本来源（取较大者）：
//       1) npm registry：npm view @elysia-stack/core versions
//       2) 配置：versions.json 的 version（若日期为今天）
//       3) 仓库内各包 package.json 当前版本（若日期为今天）
//   - 若当天没有已发布版本，则为 1（即 YYYY.M.D-1）

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..')
const SCOPE = '@elysia-stack'
/** 发布时按依赖顺序 */
const PUBLISH_ORDER = ['core', 'logger', 'auth', 'database', 'cli']
/** private 包不发布，但版本号跟着走 */
const ALL_PACKAGES = [...PUBLISH_ORDER, 'tsconfig']

function todayUtc(): string {
  const d = new Date()
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf-8')) as T
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

/** 只改顶层两个字段，其余（含单行数组格式）原样保留 */
function patchVersionLine(path: string, version: string): void {
  writeFileSync(path, readFileSync(path, 'utf-8').replace(/("version"\s*:\s*")[^"]*(")/, `$1${version}$2`))
}

/** 解析 `YYYY.M.D-N` 或 `YYYY.M.D`，返回 { date, n } */
function parseVersion(v: string): { date: string; n: number } | null {
  const m = /^(\d{4}\.\d{1,2}\.\d{1,2})(?:-(\d+))?$/.exec(v.trim())
  if (!m) return null
  return { date: m[1]!, n: m[2] ? Number(m[2]) : 0 }
}

/** npm registry 上已发布的版本（失败则返回 []） */
function publishedVersions(pkg: string, fallback: string[]): string[] {
  const proc = Bun.spawnSync(['npm', 'view', `${pkg}`, 'versions', '--json'], {
    stdout: 'pipe',
    stderr: 'pipe',
  })
  if (proc.exitCode !== 0) return fallback
  const out = new TextDecoder().decode(proc.stdout).trim()
  if (!out) return fallback
  try {
    const parsed = JSON.parse(out) as string | string[]
    const list = Array.isArray(parsed) ? parsed : [parsed]
    return [...fallback, ...list]
  } catch {
    return fallback
  }
}

function currentN(date: string, versions: string[]): number {
  let max = 0
  for (const v of versions) {
    const p = parseVersion(v)
    if (p && p.date === date) max = Math.max(max, p.n)
  }
  return max
}

function main(): void {
  const write = process.argv.includes('--write')
  const date = todayUtc()

  // 以上下文为「已存在版本」的基线
  const knownVersions: string[] = []

  const versionsPath = join(ROOT, 'versions.json')
  if (existsSync(versionsPath)) {
    const versions = readJson<{ version?: string }>(versionsPath)
    if (versions.version) knownVersions.push(versions.version)
  }

  for (const name of ALL_PACKAGES) {
    const pkgPath = join(ROOT, 'packages', name, 'package.json')
    if (!existsSync(pkgPath)) continue
    const pkg = readJson<{ version?: string }>(pkgPath)
    if (pkg.version) knownVersions.push(pkg.version)
  }

  // npm 上已发布的版本是权威（避免同号重发）
  for (const name of PUBLISH_ORDER) {
    const pkgPath = join(ROOT, 'packages', name, 'package.json')
    if (!existsSync(pkgPath)) continue
    const pkg = readJson<{ name: string }>(pkgPath)
    knownVersions.push(...publishedVersions(pkg.name, []))
  }

  const next = `${date}-${currentN(date, knownVersions) + 1}`
  const previous = currentN(date, knownVersions)

  console.log(`today (UTC) : ${date}`)
  console.log(`last on day : ${previous}`)
  console.log(`next version: ${next}`)

  if (!write) return

  // 防呆：仓库里已经有同号未发布版本 → 拒绝重复 bump
  if (knownVersions.includes(next)) {
    console.error(`refusing to write: ${next} already exists in the repo`)
    process.exit(1)
  }

  // 1) 各包 package.json 的 version
  for (const name of ALL_PACKAGES) {
    const pkgPath = join(ROOT, 'packages', name, 'package.json')
    if (!existsSync(pkgPath)) continue
    // 1) version 字段原位替换（保留文件其它排版）
    patchVersionLine(pkgPath, next)

    // 2) peerDependencies 里对官方包的精确版本 → 范围，允许同批次任意发布
    const pkg = readJson<Record<string, unknown>>(pkgPath)
    const peers = pkg.peerDependencies as Record<string, string> | undefined
    if (peers) {
      let changed = false
      for (const dep of Object.keys(peers)) {
        if (dep.startsWith(`${SCOPE}/`)) {
          peers[dep] = `>=${next}`
          changed = true
        }
      }
      if (changed) writeJson(pkgPath, pkg)
    }
  }

  // 3) versions.json
  if (existsSync(versionsPath)) {
    const versions = readJson<Record<string, unknown>>(versionsPath)
    versions.version = next
    writeJson(versionsPath, versions)
  }

  console.log(`wrote ${next} to ${ALL_PACKAGES.length} packages + versions.json`)

  // 4) 模板提示
  const templatesDir = process.env.ELYSIA_STACK_TEMPLATES_DIR
    ?? resolve(ROOT, '..', 'templates')
  if (existsSync(templatesDir)) {
    console.log('')
    console.log('Templates: dependency ranges use ">=", so no edit is needed here.')
    console.log(`  dir: ${templatesDir}`)
  }
}

main()
