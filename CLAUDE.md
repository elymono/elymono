# CLAUDE.md


- 不准多看，完成任务，不需要调研，除我我只有明确指示

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> 注意：`docs/` 下的文档是各阶段的设计/报告快照，可能已落后于源码（尤其是 CLI 在最近几次提交后已改为远程模板仓库 + Cerebro）。**以源码为准**，冲突时以本文件和 `packages/*/src` 为准，并顺手修正文档。

## 项目

Elymono：基于 Bun + Elysia 2 + InferDI 的后端框架，官方包以 `@elymono/*` 发布。
根目录是 Bun Workspaces monorepo（无 Turborepo），6 个包：`core`、`cli`、`auth`、`database`、`logger`、`tsconfig`。
`tests/validation/*`（3 个端到端验证应用）和 `examples/hello-world` **不在 workspace 内**，各有独立 lockfile 和 `node_modules`。

文档目录结构（所有 md 已收敛到 `docs/`）：

```text
docs/
├── design/                    # 跨包设计：版本、模板、CLI、文档架构、Phase 10 方案
│   └── packages/<name>/       # 单包设计/审计（架构、实现、API 设计、audit、DEVELOPER_EXPERIENCE）
└── reports/                   # 各阶段报告
    ├── packages/<name>/       # PHASE_*_REPORT.md、CORE_HARDENING_REPORT.md
    └── validation/            # PHASE_9_REPORT.md、ECOSYSTEM_INTEGRATION.md、DRIZZLE_INTEGRATION_ARCHITECTURE.md
```

新文档放对应的 `docs/` 子目录，不要散落在 `packages/`、`tests/` 或根 `design/` 下。

## 常用命令

```bash
bun install                      # 根目录安装（根只有 @types/bun；各包依赖在各自 node_modules）

bun test                         # 全部测试（会包含 _archived 的失效 legacy 测试）
bun test packages/core           # 单包
bun test packages/core/tests/config.test.ts     # 单文件
bun test -t "sortModules"        # 按测试名过滤
bun test packages/cli/tests/cli.test.ts -t "create command"

bun run typecheck                # = bun x tsc --noEmit（根 tsconfig 覆盖 packages/*/src + tests）
bun run verify:templates         # 模板生成校验
```

已知状态（2026-12-28 实测）：
- `scripts/` 只有 `version-bump.ts` 与 `publish.ts`；根 `package.json` 里的 `version:sync`、`version:check`、`docs:check`、`verify:templates` 仍指向不存在的 `scripts/*.ts`。
- `packages/cli/tests/cli.test.ts` 的 `generated project type-checks > created project passes tsc --noEmit` 需要能解析 `^0.2.0`（npm 上需已发布对应版本，或本地用 `file:` 覆盖）。
- `_archived/validation-app-legacy` 的测试引用已不存在的旧路径，必失败；不要改 `_archived/`。

## 架构

依赖层级：

```text
@elymono/core        defineApp / defineModule / defineProvider / loadConfig / deepMerge
   ├── @elymono/logger     createLoggerModule（@visulima/pail + pailPlugin 请求日志）
   ├── @elymono/auth       createAuthModule / createAuthPlugin（Better Auth）
   └── @elymono/database   createDatabaseModule / createMemoryStore（内存 KV DataStore）
@elymono/create-stack   elymono 二进制（`bun create @elymono/stack`）：create / add / remove / status / dev / build / start / gen / migrate / doctor / list
```

- `core` 是唯一基础层；其它包用 `peerDependencies: {"@elymono/core": "^0.2.0"}` 声明（范围，发 patch/minor 不用改），只在 devDependencies 里用 `workspace:*` 做本地测试。
- 官方包版本统一为 SemVer + 日期 build metadata（当前 `0.2.0+2026.12.30`，`versions.json` 的 `version` 与各包 `package.json` 一致），由 `bun run version:bump --write` 写入、`bun run publish:packages` 发布（`--tag latest`）；第三方依赖仍用范围版本（`^` / `~` / `latest`），不要求精确锁定。
- 所有包 `main`/`types` 直接指向 `./src/index.ts`，**不构建、不打包**，Bun 原生消费 TS。
- 相对 import 带 `.js` 扩展名；源码**零 `any`**；`strict` + `noUncheckedIndexedAccess` + `moduleResolution: bundler`（继承 `packages/tsconfig/base.json`）。

### core 运行机制

- 模块是纯数据描述符：`defineModule({ name, imports, providers, routes, onInit, onClose })`。
  `sortModules` 按 `imports` 拓扑排序，重名模块保留第一个（diamond 安全），循环依赖抛错。
- `defineApp(options)` 返回 `AppHandle`（`state`/`elysia`/`container`/`listen`/`close`），状态机 `Created → Initializing → Ready → Stopping → Stopped`（失败 `Failed`）。
  初始化顺序：加载配置 → 排序模块 → 建 InferDI 根容器注册 providers（含 `app.config`）→ Elysia 挂 `inferdiElysia`（请求 scope 带 `requestId`）→ 挂载各模块 `routes()` → 依次 `onInit`；失败时逆序回滚已初始化模块的 `onClose` 并 dispose 容器。`close` 逆序 `onClose` → `elysia.stop()` → `container.dispose()`。
- Provider 四种来源：`useValue`、`useFactory`（收到 resolver 对象 `{ get }`）、`useAsyncFactory`（收到按 `deps` 顺序解析好的**位置参数**）、`useClass`；必须且只能设置一个（`defineProvider` 校验）。
- 路由中取依赖：`await ctx.di.scope.getAsync(key)`（注入 `ctx.di`）；`di.scope.get` 对 async factory 不一定已解析，该项目统一用 `getAsync`。
- 配置 `loadConfig()` 优先级：builtin defaults → `config/default.ts` → `config/{NODE_ENV}.ts` → 环境变量（`SERVER_PORT`/`SERVER_HOST`，兼容 `PORT`/`HOST`）→ `options.overrides`；可传 TypeBox `schema`，返回冻结对象。`loadConfigSync` 已废弃。

### CLI（最近改动后的实际行为）

- `src/cli.ts`：基于 `@visulima/cerebro`，注册 `create`、`dev`、`build`（`--compile`）、`start`、`list`（+ `version`）。命令 handler 通过 `loader: () => import(...)` 懒加载。
- **模板来自远程 Git 仓库，不在本仓库里**：`src/templates/registry.ts` 用 `git clone --depth 1` 克隆/更新 `https://github.com/elymono/templates.git` 到
  `$XDG_CACHE_HOME/elymono/templates`（默认 `~/.cache/elymono/templates`）；环境变量覆盖：`ELYMONO_TEMPLATES_REPO`、`ELYMONO_TEMPLATES_BRANCH`、`ELYMONO_TEMPLATES_DIR`（直接指定缓存目录）。
  模板 id = 模板目录名（当前只有 `api`），元数据从仓库根 `template.json` 的 `templates.<id>` 读；默认模板 `api`。
  `list`/`create` 甚至会触发首次 clone 和网络请求。
- `src/templates/render.ts`：递归复制，跳过 `node_modules`、`.git`、`bun.lock(b)`、`.DS_Store`、`*.log`；
  **只在 `package.json` 和 `README.md` 替换 `__PROJECT_NAME__`**（其余文件二进制安全复制）；渲染后校验 `package.json` 是合法 JSON 且无残留占位符；模板内出现 `file:` 依赖会作为内部错误（退出码 3）。
- `src/commands/create.ts`：模板解析（`--template`，未知则列表报错退出 1；缺省用默认模板）→ 校验名（拒绝 `..`、长度 ≤ 214；scope 名取 `/` 后部分作目录名）→ 目标目录（`--dir` 或 `<name>`，存在且非空则退出 1）→ 渲染 → 默认在目标目录 `bun install`（cerebro 把 `--no-install` 解析为 `options.install === false`；安装失败退出 2）→ 打印 `bun dev` 提示与 `template.json` 的 notes。
- `src/utils/project.ts::findProjectRoot()`：从 cwd 向上最多 10 层，找 `dependencies['@elymono/core']` 或 `name` 以 `elymono` 开头的 `package.json`（`examples/hello-world` 的包名 `elymono-hello-world` 符合）。
- `src/utils/entry.ts::resolveEntry()`：显式参数 > `src/index.ts` > `src/app.ts`（兼容旧项目）；显式入口不存在时由调用方报错。
- `dev`：`bun --watch <entry>`，`NODE_ENV` 默认 `development`；`build`：`bun build <entry> --outdir=dist --target=bun --production`，`--compile` 时改为 `--compile --outfile=dist/app`；`start`：优先 `dist/app` 可执行，其次 `dist/app.js`（`bun dist/app.js`），或显式入口。

### 集成包要点

- `logger`：`createLoggerModule({ level, scope, excludeRoutes, includeRoutes })`，注册 `LOGGER_KEY` provider，`routes()` 里用 `require('elysia')` 懒加载 + `pailPlugin`；`useLogger` 是 pail 的再导出。生产默认 level `info`，否则 `debug`。
- `auth`：`createAuthModule({ options, autoMigrate=true, logger })` 急切建 `betterAuth(options)`；注册 `AUTH_CONFIG_KEY`/`AUTH_INSTANCE_KEY`；`routes()` 把 `auth.handler` `.mount()`；`onInit` 用 `getMigrations()` 自动迁移（`unsafeChanges` → 抛错，`schemaProblems` → warn，有变更才 `runMigrations()`）；`onClose` 不关数据库连接（调用方持有）。`createAuthPlugin(auth)` 提供 `auth: true` 宏：derive 里查 session，无 session 返回 401，并注入 `user`/`session`。body TypeBox 校验先于 auth 宏执行。
- `database`：`createDatabaseModule({ driver='memory', seed })`，注册 `DATA_STORE_KEY` 的 `DataStore`（`get/getAll/set/delete/clear`，collection → id 双层 Map）；当前只有 memory driver。
- Elysia 路由校验统一用 TypeBox（`t.Object` 等），与 `@elymono/core` 的 `AppConfig` schema 用法一致。

### 验证应用（`tests/validation/`）

以 `file:` 依赖引用本地 `packages/*`，是端到端参考：
- `db-validation-app`：memory store + logger；
- `auth-validation-app`：Better Auth 集成；
- `ecosystem-validation-app`：SQLite + Drizzle ORM + Better Auth 全链路（`drizzle/` 迁移与 CRUD 测试）；其 `app.ts` 里用 `require('better-auth')` 再建了一个 auth 实例的写法是历史遗留，不要照抄进正式包。

## 约定

- 命名：包 `@elymono/<name>` ↔ `packages/<name>` ↔ 模块文件 `<name>.ts`；module `name` kebab-case；provider key `<package>.<service>` 点分命名空间；公开 API 只从各包 `src/index.ts` 导出（Module、Provider key、类型接口，内部 helper 不导出）。
- 版本（现状，详见 `docs/design/DATE_BASED_VERSIONING.md`）：官方包统一用日期版本 `YYYY.M.D`（不补零，当前 `2026.12.24`），`versions.json` 的 `version` 与各包一致；**手工维护**，没有 `version-sync` / `version-check` 脚本（根 `package.json` 里这几个 script 指向不存在的 `scripts/*.ts`）。官方包间 `peerDependencies` 用精确日期版本、cli 的 `dependencies` 用 `workspace:*`；**第三方依赖保留范围版本**（`^` / `~` / `latest`）。模板里禁止 `file:` 依赖。
- 外部包参考版本见 `versions.json` 的 `external`（elysia `2.0.0-rc.7`、`@inferdi/inferdi` `7.0.1`、`better-auth` `1.7.31`、`@visulima/pail` `6.0.1`、`drizzle-orm` `0.44.7` 等），但它不驱动各包 `package.json`。
- npm 发布：npm 组织 `elymono`、GitHub 组织 `elymono`，scope `@elymono`；CLI 包名是 `@elymono/create-stack`（`bun create @elymono/stack` 解析到它），bin 名 `elymono`；`bun publish` 会使用根 `package.json` 的 `publishConfig.registry`（`https://registry.npmjs.org/`，上游源）与 `access: public`，因此先 `npm login --registry https://registry.npmjs.org/`。步骤见 `docs/design/DATE_BASED_VERSIONING.md` §7（先 core 后其余包，`tsconfig` 是 private 不发布）。
- 改 public API、CLI 参数或模板机制后，同步更新 `docs/design/` 对应文档和 `docs/design/packages/core/PUBLIC_API_AUDIT.md`；文档里标着「设计稿 / 尚未实施」的是计划而非现状，与源码冲突时以源码为准。
- visulima 生态优先：CLI 终端输出用 `@visulima/cerebro`、`@visulima/tabular`、`@visulima/spinner` 等，不要换回手写/commander。
