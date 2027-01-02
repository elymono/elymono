# Package Version Strategy — 版本同步与检查（现状说明）

> 状态：已按 2027-01-02 的源码校准（当前版本 `0.2.1+2026.12.31`）。版本号规则见 `DATE_BASED_VERSIONING.md`；
> 同步与发布由 `scripts/version-bump.ts`、`scripts/publish.ts` 完成（见 §1）。

## 1. 版本号怎么维护

由 `bun run version:bump --write` 统一写入（SemVer + 日期 build metadata，当前 `versions.json` 的 `version`）：

| 位置 | 内容 | 示例 |
|---|---|---|
| `packages/core/package.json` | `version` | `<version>` |
| `packages/schema/package.json` | `version` | `<version>` |
| `packages/tsconfig/package.json` | `version`（公开包，随其它包发布） | `<version>` |
| `packages/cli/package.json` | `version` | `<version>` |
| `packages/logger/package.json` | `version`；`peerDependencies["@elymono/core"]` | `<version>`；`^0.2.0` |
| `packages/auth/package.json` | `version`；`peerDependencies["@elymono/core"]` | `<version>`；`^0.2.0` |
| `packages/database/package.json` | `version`；`peerDependencies["@elymono/core"]` | `<version>`；`^0.2.0` |
| `packages/worker/package.json` | `version`；`peerDependencies["@elymono/core"]` | `<version>`；`^0.2.0` |
| `versions.json` | `version` | `<version>` |

`version:bump` 默认 patch+1，`--minor` / `--major` 递增对应段，`--init` 设为 `0.1.0`；不带 `--write` 只预览。
`publish:packages` 按 `core → schema → tsconfig → logger → auth → database → worker → cli` 顺序执行 `bun publish --access public --tag latest`（`scripts/publish.ts` 的 `PUBLISH_ORDER`；`private: true` 的包自动跳过）。

CLI 不维护单独的版本常量：`packages/cli/src/cli.ts` 在运行时读取 `packages/cli/package.json`，把 `name` / `version` 传给 Cerebro。`--version` 输出 `<version>`。

`versions.json` 里的 `external` 是外部依赖的参考版本表（elysia、better-auth、@visulima/pail 等），**不驱动**各包 `package.json`；各包第三方依赖仍写范围版本（`^` / `~` / `latest`）或 monorepo 内的 `catalog:`。

## 2. 依赖规则

| 关系 | 写法 |
|---|---|
| 官方包 → `@elymono/core`（peer） | 范围 `^0.2.0` |
| 官方包 → `@elymono/core`（cli 的 dependencies） | `workspace:*`（`bun publish` 时改写为实际版本） |
| 官方包 → 第三方 | 范围版本，例如 `better-auth: "~1.7.31"`、`elysia: "2.0.0-rc.13"`、`typebox: "^1.4.12"` |
| 模板 → 官方包 | 范围 `^0.2.0`（模板在远程 `Elymono/templates` 仓库，不在本仓库内；模板根 `workspaces.catalog` 统一管理） |
| 模板 | 禁止 `file:` 依赖 |

## 3. Bun Workspace

根 `package.json` 声明：

```json
{
  "name": "elymono",
  "private": true,
  "workspaces": ["packages/*"]
}
```

- 只有 `packages/*` 进入 workspace；`tests/validation/*` 与 `examples/hello-world` 保持独立，用 `file:` 依赖本地包，用于端到端验证。
- 根 `package.json` 的 `catalog` 统一管理第三方依赖版本（elysia、better-auth、@inferdi/*、typebox、typebox-standard-schema、@visulima/*、@types/bun、typescript），各包用 `"catalog:"` 引用；实际解析版本见 `bun.lock`。
- 根目录只有一份 `bun.lock`；各包依赖装在各自的 `node_modules` 下。

## 4. 本地验证包

官方包已发布到 npm（`0.2.1`），模板与生成项目按 `^0.2.0` 从 npm 安装；只有验证应用/示例通过 `file:` 依赖本地目录：

```json
{
  "dependencies": {
    "@elymono/core": "file:../../../packages/core"
  }
}
```

`tests/validation/ecosystem-validation-app/package.json`、`auth-validation-app`、`db-validation-app`、`examples/hello-world` 都是这种方式。生成项目的 type-check 测试（`packages/cli/tests/cli.test.ts`）会把生成的 `package.json` 里的 `@elymono/core` 改写为 `file:` 再 `bun install`、`tsc --noEmit`。

## 5. 尚未实施 / 旧方案遗留

| 旧设计 | 现状 |
|---|---|
| `scripts/version-sync.ts`（`bun run version:sync`） | 由 `scripts/version-bump.ts --write`（`bun run version:bump`）替代 |
| `scripts/version-check.ts`（`bun run version:check`） | 不存在；根 `package.json` 仍指向不存在的 `scripts/version-check.ts`（待实现） |
| `scripts/docs-check.ts`（`bun run docs:check`） | 不存在；根 `package.json` 仍指向它 |
| `scripts/verify-templates.ts`（`bun run verify:templates`） | 不存在；根 `package.json` 仍指向它 |
| `cli-elysia/src/version.ts` 生成文件 | 不需要了，运行时读 `package.json` |
| workspace 含 `core`、`cli-elysia`、`elymono` | 实际只有 `packages/*`；`elymono` 包装包未创建 |
| 各包精确第三方版本 | 已放弃，第三方依赖保留范围版本 |

如果以后补上同步/检查脚本，按下表写入：各包 `version`；auth/database/logger 的 `peerDependencies["@elymono/core"]`；`versions.json` 的 `version`。模板仓库里的 `package.json` 由模板仓库自己维护。

## 6. Git Tag

每个发布打 annotated tag `v<version>`，如 `v0.1.0`。

## 7. Phase 10 / Phase 11 分工

| 任务 | Phase | 状态 |
|---|---|---|
| `versions.json`、统一版本号 | 10 | 已完成（当前 `versions.json` 的 `version`，`version:bump` 维护） |
| 模板系统、CLI `create` 体验 | 10 | 已改为远程模板仓库方案，见 `CLI_TEMPLATE_DESIGN.md` |
| Git 仓库初始化 | 10 | 已完成 |
| npm 发布、registry 模式生成测试 | 11 | 待做，步骤见 `DATE_BASED_VERSIONING.md` §7 |
