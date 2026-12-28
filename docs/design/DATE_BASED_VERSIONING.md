# Date-Based Versioning — Elysia-Stack 版本管理规范

> 状态：已实施（2026-12-28 更新，以当前源码为准）。
> 与旧设计稿的主要差异见 §9。

## 1. 版本格式

```text
MAJOR.MINOR.PATCH+YYYY.M.D
```

SemVer 主版本 + 日期 build metadata（UTC）。例：`0.1.0+2026.12.28`。
build metadata 不参与版本比较，`^0.1.0` 这类范围可直接匹配到最新 patch。
所有官方包共用同一版本号；改小时（默认）递增 patch，`--minor` / `--major` 递增对应段。

发布流程：

```bash
bun run version:bump --write      # 写各包 version、peer 范围、versions.json
bun run publish:packages --dry-run
bun run publish:packages          # 按 core → logger → auth → database → cli 顺序，统一 --tag latest
```

旧格式 `2026.12.24` / `2026.12.24-1` 已废弃。模板依赖写 `^0.1.0`，发 patch/minor 后无需改模板。

## 2. 统一版本

所有官方包使用同一个日期版本。当前仓库中的 `version` 均为 `2026.12.24`：

```text
@elysia-stack/core       2026.12.24
@elysia-stack/cli        2026.12.24
@elysia-stack/logger     2026.12.24
@elysia-stack/auth       2026.12.24
@elysia-stack/database   2026.12.24
@elysia-stack/tsconfig   2026.12.24   （private，不发布）
```

对外发布的是前 5 个包，同一版本号一起发。`@elysia-stack/tsconfig` 是仓库内部共用的 tsconfig 基线，`private: true`，不发布。

## 3. 版本号落在哪里

| 位置 | 值 | 说明 |
|---|---|---|
| 各官方包 `package.json` 的 `version` | `2026.12.24` | 目前手工同步，没有 `version-sync` 脚本 |
| `package.json` 的 `peerDependencies["@elysia-stack/core"]`（auth / database / logger） | `2026.12.24` | 精确版本 |
| `package.json` 的 `dependencies["@elysia-stack/core"]`（cli） | `workspace:*` | Bun workspace 协议，发布时由 `bun publish` 自动改写为实际版本 |
| `versions.json` | `{"version": "2026.12.24", "external": {...}}` | `version` 与各包一致；`external` 记录外部依赖的参考版本 |
| CLI 的版本输出 | 运行时读取 `packages/cli/package.json` | `Bun.file(new URL('../package.json', import.meta.url)).json()`，没有硬编码 |

`versions.json` 的 `external` 目前只是参考表，**不驱动**各包 `package.json`：

```json
{
  "version": "2026.12.24",
  "external": {
    "elysia": "2.0.0-rc.7",
    "@inferdi/inferdi": "7.0.1",
    "@inferdi/elysia2": "7.0.1",
    "better-auth": "1.7.31",
    "@visulima/pail": "6.0.1",
    "drizzle-orm": "0.44.7",
    "drizzle-kit": "0.30.0",
    "@types/bun": "1.3.4",
    "typescript": "5.9.3"
  }
}
```

## 4. 依赖规则（以现状为准）

| 位置 | 规则 | 现状 |
|---|---|---|
| 官方包之间的 `peerDependencies` | 精确版本 | auth / database / logger 写 `"@elysia-stack/core": "2026.12.24"` |
| 官方包之间的 `dependencies`（cli） | `workspace:*` | 发布时由 `bun publish` 替换成实际版本 |
| 官方包对第三方 | 范围版本 | `^` / `~` / `latest` 均可，例如 `better-auth: "~1.7.31"`、`@visulima/pail: "latest"`、`typebox: "^1.4.12"` |
| 模板的依赖 | 精确版本（设计目标） | 模板在远程 `Elysia-Stack/templates` 仓库，当前 `api/package.json` 用 `"@elysia-stack/core": "2026.12.24"` 等精确值 |
| 模板 | 禁止 `file:` 依赖 | CLI 渲染前会检查，命中则退出码 3 |

**旧稿「所有依赖禁止 `^`、`~`、`*`、`latest`」已废弃**：第三方依赖使用范围版本是当前约定，不要求精确锁定。

## 5. Git Tag

每个发布一个 annotated tag：`v2026.12.24`。

## 6. 发布日

以 UTC 为准。版本号由 `date -u +%Y.%-m.%-d` 得出。

## 7. npm 发布（`@elysia-stack` scope）

scope 组织是 **`elysia-stack`**（npm 上 `@elysia-stack` 对应组织 `elysia-stack`）。首次发布前确认（或创建）该组织并完成登录：

```bash
npm login                                  # 登录 npm 账号（需已加入 elysia-stack 组织）
npm org ls elysia-stack                    # 确认账号在组织内、有 publish 权限
npm access list packages elysia-stack      # 查看组织下已有包
```

**前置条件（当前仓库尚未做）**

- 未登录/未配置 `~/.npmrc`（`//registry.npmjs.org/:_authToken=...`）。
- 首次发布的包在 scope 下默认是私有，需要在各包 `package.json` 加 `"publishConfig": { "access": "public" }`，或在发布时加 `--access public`。
- `elysia-stack` 无参数时依赖远程模板仓库 `Elysia-Stack/templates`，不影响发布本身，但模板里的 `__PROJECT_NAME__` 占位符和版本号要先在模板仓库里定稿。

**发布前**

1. 所有包 `version` 同步到同一天（当前 `2026.12.24`）；改版本后顺手跑 `bun x tsc --noEmit` 与各包 `bun test`。
2. 打 tag：`git tag -a v2026.12.24 -m "release v2026.12.24"`，推送 `git push origin main --tags`。
3. `bun install` 刷新 `bun.lock`（根 workspace 的 lockfile 要和各包 `package.json` 一致）。

**发布（按依赖顺序）**

```bash
# 1) 基础层
cd packages/core && bun publish --access public

# 2) 其余包（peer/dependencies 指向 core 的日期版本）
cd packages/cli      && bun publish --access public
cd packages/logger   && bun publish --access public
cd packages/auth     && bun publish --access public
cd packages/database && bun publish --access public
```

`bun publish` 会把 `workspace:*` 改写为实际版本（cli 对 core 的依赖），并把 `publishConfig.access` 应用到 tarball。也可以先在包目录 `bun pm pack --dry-run` 检查 tarball 内容，确认不含测试与无关文件。

`packages/tsconfig` 是 `private: true`，**不要发布**；`create-elysia-stack` 包装包尚未实现，暂不发布。

**发布后验证**

```bash
npm view @elysia-stack/core version           # 应为 2026.12.24
npm view @elysia-stack/cli bin               # 确认 bin 指向 src/cli.ts
mkdir /tmp/try && cd /tmp/try && bunx @elysia-stack/cli --version
```

**回滚/重发**

- 已发布的版本号不可复用：改完后用新的日期版本重发（如当天的 `2026.12.28`）。
- 发错包可用 `npm unpublish @elysia-stack/<name>@<version>`（72 小时内，且没有下游依赖时）。

## 8. 不在当前范围内

以下机制第一版不实现：

- RC / 预发布版本
- 同日多次发布（`-1`、`-2` 后缀）
- 单包紧急发布
- 多种 dist-tag 管理
- 发布失败自动恢复（没有 `scripts/version-sync.ts` / `version-check.ts`，版本号手工维护）

## 9. 与旧设计稿的差异

| 旧设计 | 现状 |
|---|---|
| `scripts/version-sync.ts`、`version-check.ts` 自动同步 | `scripts/` 为空，版本号手工改；`package.json` 里的 `version:sync` / `version:check` 脚本目前指向不存在的文件 |
| CLI 的 `src/version.ts` 由脚本生成 | CLI 运行时读 `packages/cli/package.json`，无生成文件 |
| 所有依赖精确版本，禁止 `^` / `~` / `latest` | 仅官方包间 `peerDependencies` 精确；第三方依赖沿用范围版本 |
| 包清单含 `create-elysia-stack` | 包装包尚未创建；另有 `@elysia-stack/tsconfig`（private） |
| 模板在仓库内 `template/api`、`template/fullstack` | 模板在远程仓库 `Elysia-Stack/templates`，CLI 负责 clone/更新到缓存 |
