# Date-Based Versioning — Elymono 版本管理规范

> 状态：已实施（2027-01-02 校准，以当前源码为准；当前版本 `0.2.1+2026.12.31`）。

## 1. 版本格式

```text
MAJOR.MINOR.PATCH+YYYY.M.D
```

SemVer 主版本 + 日期 build metadata（UTC）。例：`0.2.1+2026.12.31`。
build metadata 不参与版本比较，`^0.2.0` 这类范围可直接匹配到最新 patch。
所有官方包共用同一版本号；改小时（默认）递增 patch，`--minor` / `--major` 递增对应段。

发布流程：

```bash
bun run version:bump --write      # 写各包 version、peer 范围、versions.json
bun run publish:packages --dry-run
bun run publish:packages          # 按 core → schema → tsconfig → logger → auth → database → worker → cli 顺序，统一 --tag latest
```

旧格式 `2026.12.24` / `2026.12.24-1` 已废弃。模板依赖写 `^0.2.0`，发 patch/minor 后无需改模板。

## 2. 统一版本

所有官方包使用同一个日期版本，当前值取 `versions.json` 的 `version`（各包 `package.json` 的 `version` 与之一致）：

```text
@elymono/core       YYYY.M.D
@elymono/schema     YYYY.M.D
@elymono/tsconfig   YYYY.M.D
@elymono/logger     YYYY.M.D
@elymono/auth       YYYY.M.D
@elymono/database   YYYY.M.D
@elymono/worker     YYYY.M.D
@elymono/create-stack YYYY.M.D
```

对外发布的是以上 **8 个包**，同一版本号一起发。`@elymono/tsconfig` 是**公开包**（不是 `private`）：模板根 `package.json` 的 `devDependencies` 与 `apps/api`、`apps/web` 的 tsconfig 都写 `"@elymono/tsconfig": "^0.2.0"` / `extends: "@elymono/tsconfig/base.json"`，所以它必须随其它包一起发布。它只含 `base.json`（`files: ["base.json"]`）。

`scripts/publish.ts` 的 `PUBLISH_ORDER` 与 `scripts/version-bump.ts` 的 `ALL_PACKAGES` 必须都包含这 8 个包（`version-bump` 的 `ALL_PACKAGES = [...PUBLISH_ORDER, 'tsconfig']`），漏掉 `tsconfig` 会导致模板 `bun install` 解析 `@elymono/tsconfig@^0.2.0` 失败（npm 上只有旧的 `0.1.2`）。

## 3. 版本号落在哪里

| 位置 | 值 | 说明 |
|---|---|---|
| 各官方包 `package.json` 的 `version` | 当前 `versions.json` 的 `version` | 由 `version:bump` 同步，没有 `version-sync` 脚本 |
| `package.json` 的 `peerDependencies["@elymono/core"]`（auth / database / logger / worker） | `^0.2.0` | 范围，`version:bump` 写成 `^<major>.<minor>.0` |
| `package.json` 的 `dependencies["@elymono/core"]`（cli、worker） | `workspace:*` / `^0.2.0` | cli 用 `workspace:*`（发布时改写为实际版本）；worker 用 `^0.2.0` |
| `versions.json` | `{"version": "...", "external": {...}}` | `version` 与各包一致；`external` 记录外部依赖的参考版本 |
| CLI 的版本输出 | 运行时读取 `packages/cli/package.json` | `Bun.file(new URL('../package.json', import.meta.url)).json()`，没有硬编码 |

`versions.json` 的 `external` 目前只是参考表，**不驱动**各包 `package.json`：

```json
{
  "version": "0.2.1+2026.12.31",
  "external": {
    "elysia": "2.0.0-rc.13",
    "@inferdi/inferdi": "7.0.1",
    "@inferdi/elysia2": "7.0.1",
    "better-auth": "1.7.31",
    "@visulima/pail": "6.0.1",
    "drizzle-orm": "0.44.7",
    "drizzle-kit": "0.31.11",
    "@types/bun": "1.3.4",
    "typescript": "5.9.3"
  }
}
```

## 4. 依赖规则（以现状为准）

| 位置 | 规则 | 现状 |
|---|---|---|
| 官方包之间的 `peerDependencies` | 范围 `^<major>.<minor>.0` | auth / database / logger / worker 写 `"@elymono/core": "^0.2.0"` |
| 官方包之间的 `dependencies`（cli） | `workspace:*` | 发布时由 `bun publish` 替换成实际版本 |
| 官方包对第三方 | 范围版本 | `^` / `~` / `latest` 均可，例如 `better-auth: "~1.7.31"`、`@visulima/pail: "catalog:"`（monorepo 内）、`typebox: "^1.4.12"` |
| 模板的官方依赖 | 范围 `^0.2.0`（bun catalog） | `templates/base/package.json` 的 `workspaces.catalog` 定义 `@elymono/{auth,core,logger,schema,worker,create-stack,tsconfig}: "^0.2.0"`；`apps/api` 引入 auth / core / logger / schema，`apps/web` 引入 schema + tsconfig |
| 模板 | 禁止 `file:` 依赖 | CLI 渲染前会检查，命中则退出码 3 |

**旧稿「所有依赖禁止 `^`、`~`、`*`、`latest`」已废弃**：第三方依赖使用范围版本是当前约定，不要求精确锁定。

## 5. Git Tag

每个发布一个 annotated tag：`vYYYY.M.D`。

## 6. 发布日

以 UTC 为准。版本号由 `date -u +%Y.%-m.%-d` 得出。

## 7. npm 发布（`@elymono` scope）

scope 组织是 **`elymono`**（npm 上 `@elymono` 对应组织 `elymono`）。首次发布前确认（或创建）该组织并完成登录：

```bash
npm login                                  # 登录 npm 账号（需已加入 elymono 组织）
npm org ls elymono                    # 确认账号在组织内、有 publish 权限
npm access list packages elymono      # 查看组织下已有包
```

**前置条件（当前仓库尚未做）**

- 未登录/未配置 `~/.npmrc`（`//registry.npmjs.org/:_authToken=...`）。
- 首次发布的包在 scope 下默认是私有，需要在各包 `package.json` 加 `"publishConfig": { "access": "public" }`，或在发布时加 `--access public`（`publish.ts` 已带 `--access public`）。
- `elymono` 无参数时依赖远程模板仓库 `Elymono/templates`，不影响发布本身，但模板里的 `__PROJECT_NAME__` 占位符和版本号要先在模板仓库里定稿。

**发布前**

1. 所有包 `version` 同步到同一天（当前为 `versions.json` 的 `version`）；改版本后顺手跑 `bun x tsc --noEmit` 与各包 `bun test`。
2. 打 tag：`git tag -a vYYYY.M.D -m "release vYYYY.M.D"`，推送 `git push origin main --tags`。
3. `bun install` 刷新 `bun.lock`（根 workspace 的 lockfile 要和各包 `package.json` 一致）。

**发布（按依赖顺序）**

用脚本（一次跑完 8 个包，任一失败汇总退出码 1）：

```bash
bun scripts/version-bump.ts --write   # 递增版本并写入各包 package.json + versions.json
bun scripts/publish.ts --dry-run      # 先看顺序与版本
bun scripts/publish.ts                # core → schema → tsconfig → logger → auth → database → worker → cli
```

手工等价命令（顺序同上）：

```bash
cd packages/core      && bun publish --access public --tag latest
cd packages/schema    && bun publish --access public --tag latest
cd packages/tsconfig  && bun publish --access public --tag latest
cd packages/logger    && bun publish --access public --tag latest
cd packages/auth      && bun publish --access public --tag latest
cd packages/database  && bun publish --access public --tag latest
cd packages/worker    && bun publish --access public --tag latest
cd packages/cli       && bun publish --access public --tag latest
```

`bun publish` 会把 `workspace:*` 改写为实际版本（cli 对 core 的依赖），并把 `publishConfig.access` 应用到 tarball。也可以先在包目录 `bun pm pack --dry-run` 检查 tarball 内容，确认不含测试与无关文件。

`packages/tsconfig` 是公开包，必须随其它包一起发布（模板 `bun install` 会解析 `@elymono/tsconfig@^0.2.0`）；`scripts/publish.ts` 遇到 `"private": true` 的包会自动跳过。`elymono` 包装包尚未实现，暂不发布。

**发布后验证**

```bash
npm view @elymono/core version           # 应为 YYYY.M.D 形式（如 0.2.1+2026.12.31）
npm view @elymono/tsconfig version       # 必须存在，否则模板 bun install 失败
npm view @elymono/create-stack bin       # 确认 bin 指向 src/cli.ts
mkdir /tmp/try && cd /tmp/try && bunx @elymono/create-stack --version
```

**回滚/重发**

- 已发布的版本号不可复用：改完后用新的日期版本重发（如当天的 `2026.12.28`）。
- 发错包可用 `npm unpublish @elymono/<name>@<version>`（72 小时内，且没有下游依赖时）。
