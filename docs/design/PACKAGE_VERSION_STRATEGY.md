# Package Version Strategy — 版本同步与检查（现状说明）

> 状态：已按 2026-12-28 的源码校准。版本号规则见 `DATE_BASED_VERSIONING.md`；
> 同步与发布由 `scripts/version-bump.ts`、`scripts/publish.ts` 完成（见 §1）。

## 1. 版本号怎么维护

由 `bun run version:bump --write` 统一写入（SemVer + 日期 build metadata，当前 `0.1.0+2026.12.28`）：

| 位置 | 内容 | 当前值 |
|---|---|---|
| `packages/core/package.json` | `version` | `0.1.0+2026.12.28` |
| `packages/cli/package.json` | `version` | `0.1.0+2026.12.28` |
| `packages/logger/package.json` | `version`；`peerDependencies["@elysia-stack/core"]` | `0.1.0+2026.12.28`；`^0.1.0` |
| `packages/auth/package.json` | `version`；`peerDependencies["@elysia-stack/core"]` | `0.1.0+2026.12.28`；`^0.1.0` |
| `packages/database/package.json` | `version`；`peerDependencies["@elysia-stack/core"]` | `0.1.0+2026.12.28`；`^0.1.0` |
| `packages/tsconfig/package.json` | `version`（`private: true`，不发布） | `0.1.0+2026.12.28` |
| `versions.json` | `version` | `0.1.0+2026.12.28` |

`version:bump` 默认 patch+1，`--minor` / `--major` 递增对应段，`--init` 设为 `0.1.0`；不带 `--write` 只预览。
`publish:packages` 按 `core → logger → auth → database → cli` 顺序执行 `bun publish --access public --tag latest`。

CLI 不维护单独的版本常量：`packages/cli/src/cli.ts` 在运行时读取 `packages/cli/package.json`，把 `name` / `version` 传给 Cerebro。`--version` 输出 `0.1.0+2026.12.28`。

`versions.json` 里的 `external` 是外部依赖的参考版本表（elysia、better-auth、@visulima/pail 等），**不驱动**各包 `package.json`；各包第三方依赖仍写范围版本（`^` / `~` / `latest`）。

## 2. 依赖规则

| 关系 | 写法 |
|---|---|
| 官方包 → `@elysia-stack/core`（peer） | 范围 `^0.1.0` |
| 官方包 → `@elysia-stack/core`（cli 的 dependencies） | `workspace:*`（`bun publish` 时改写为实际版本） |
| 官方包 → 第三方 | 范围版本，例如 `better-auth: "~1.7.31"`、`elysia: "2.0.0-rc.7"`、`@visulima/pail: "latest"` |
| 模板 → 官方包 | 范围 `^0.1.0`（模板在远程 `Elysia-Stack/templates` 仓库，不在本仓库内） |
| 模板 | 禁止 `file:` 依赖 |

## 3. Bun Workspace

根 `package.json` 声明：

```json
{
  "name": "elysia-stack",
  "private": true,
  "workspaces": ["packages/*"]
}
```

- 只有 `packages/*` 进入 workspace；`tests/validation/*` 与 `examples/hello-world` 保持独立，用 `file:` 依赖本地包，用于端到端验证。
- 根 `package.json` 的 `catalog` 只定义了 `@types/bun` 和 `typescript`，各包用 `"catalog:"` 引用，实际版本取自 `bun.lock`。
- 根目录只有一份 `bun.lock`；各包依赖装在各自的 `node_modules` 下。

## 4. 本地验证未发布包

官方包尚未发布到 npm，验证应用/示例通过 `file:` 依赖本地目录：

```json
{
  "dependencies": {
    "@elysia-stack/core": "file:../../../packages/core"
  }
}
```

`tests/validation/ecosystem-validation-app/package.json`、`auth-validation-app`、`db-validation-app`、`examples/hello-world` 都是这种方式。生成项目的 type-check 测试（`packages/cli/tests/cli.test.ts`）会把生成的 `package.json` 里的 `@elysia-stack/core` 改写为 `file:` 再 `bun install`、`tsc --noEmit`。

## 5. 尚未实施 / 旧方案遗留

| 旧设计 | 现状 |
|---|---|
| `scripts/version-sync.ts`（`bun run version:sync`） | 由 `scripts/version-bump.ts --write`（`bun run version:bump`）替代 |
| `scripts/version-check.ts`（`bun run version:check`） | 不存在；根 `package.json` 仍指向不存在的 `scripts/version-check.ts`（待实现） |
| `scripts/docs-check.ts`（`bun run docs:check`） | 不存在；根 `package.json` 仍指向它 |
| `scripts/verify-templates.ts`（`bun run verify:templates`） | 不存在；根 `package.json` 仍指向它 |
| `cli-elysia/src/version.ts` 生成文件 | 不需要了，运行时读 `package.json` |
| workspace 含 `core`、`cli-elysia`、`create-elysia-stack` | 实际只有 `packages/*`；`create-elysia-stack` 包装包未创建 |
| 各包精确第三方版本 | 已放弃，第三方依赖保留范围版本 |

如果以后补上同步/检查脚本，按下表写入：各包 `version`；auth/database/logger 的 `peerDependencies["@elysia-stack/core"]`；`versions.json` 的 `version`。模板仓库里的 `package.json` 由模板仓库自己维护。

## 6. Git Tag

每个发布打 annotated tag `v<version>`，如 `v0.1.0`。

## 7. Phase 10 / Phase 11 分工

| 任务 | Phase | 状态 |
|---|---|---|
| `versions.json`、统一版本号 | 10 | 已完成（当前 `0.1.0+2026.12.28`，`version:bump` 维护） |
| 模板系统、CLI `create` 体验 | 10 | 已改为远程模板仓库方案，见 `CLI_TEMPLATE_DESIGN.md` |
| Git 仓库初始化 | 10 | 已完成 |
| npm 发布、registry 模式生成测试 | 11 | 待做，步骤见 `DATE_BASED_VERSIONING.md` §7 |
