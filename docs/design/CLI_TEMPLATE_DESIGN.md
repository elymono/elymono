# CLI Template Design — 模板系统与创建体验

> 状态：部分实施；与现状不一致处以 §0 为准（2026-12-29 校准）。
> 现有 CLI：`packages/cli`（`@elymono/create-stack`）。本设计扩展它，不重写。

## 0. 现状（与后文设计稿的差异）

后文是 Phase 10 Step 2 的设计稿，实施时有多处偏离，**以本节为准**：

| 旧设计（后文） | 当前实现 |
|---|---|
| 模板在 `src/template/{api,fullstack}`，随 CLI 打包 | 模板在远程 Git 仓库 `https://github.com/elymono/templates.git`（`src/templates/registry.ts`）。CLI 用 `git clone --depth 1` / `fetch` 同步到 `~/.cache/elymono/templates`；可用 `ELYMONO_TEMPLATES_REPO`、`ELYMONO_TEMPLATES_BRANCH`、`ELYMONO_TEMPLATES_DIR` 覆盖。模板目录读仓库根 `elymono.stack.json` 的 `templates.<id>.dir`（当前只有 `base`，目录 `templates/base/`） |
| 两个模板：`api`、`fullstack` | 远程仓库当前只有 `base`（全栈骨架：`apps/api` + `apps/web` + `packages/{db,ui}` + `deploy/`） |
| CLI 零外部依赖、`process.argv` 手工解析 | 基于 `@visulima/cerebro`，`create` / `add` / `remove` / `status` / `dev` / `build` / `start` / `gen` / `migrate` / `doctor` / `list` 命令；输出用 `@visulima/tabular`、`@visulima/spinner`；命令 handler 懒加载 |
| 版本号由 `version-sync` 生成 `src/version.ts` | `src/cli.ts` 运行时用 `Bun.file(new URL('../package.json', import.meta.url)).json()` 读取 `name` / `version` 传给 Cerebro |
| `create` 支持交互式提问、`--yes` 默认模板 | 实际：`name` 必填；`--template` 缺省用 `base`（`templates.find(t => t.id === 'base') ?? templates[0]`）；`--yes` 选项存在但无交互流程；非 TTY 不会提问 |
| 模板依赖全部精确版本 | 模板仓库根 `package.json` 用 bun `workspaces.catalog` 统一管理：官方包 `^0.2.0`（auth/core/logger/schema/worker/create-stack/tsconfig）、第三方 `catalog:` 引用；`apps/api` 依赖 `@elymono/{auth,core,logger,schema}`，`apps/web` 依赖 `@elymono/{schema,tsconfig}` |

0.2 变更（2026-12-31 起实施）：

- **模块契约**：模块有独立 `contract/` 目录（TypeBox schema + `Static` 类型，`@module/contract/...` 导入）。`elymono add` 把模块的 `web/{components,lib}` 与 `contract/` 一起复制到 `apps/web/src/modules/<id>/`，并把 `@module/` 前缀重写为相对路径（`packages/cli/src/utils/routes.ts::installModuleWebSupport`）。
- **Elysia 路由规范**：路由 option 里声明 `params` / `body` / `response`（`response` 只放成功状态码，如 `200`）；handler 从 ctx 解构 `status` 并返回数字状态码（`status(401, ...)`），预期拒绝用 `return status(...)`，抛出的错误交给 Elysia 内置错误类（`NotFound` / `ParseError` / `ValidationError` / `HTTPError`）与 `onError`；用 `diScope<Services>()` 让 `ctx.di.scope.get(key)` 类型完整。
- CLI 已发布的 `0.2.1` 包含上述 contract 复制逻辑；`@elymono/tsconfig` 必须随包发布（见 `DATE_BASED_VERSIONING.md`）。

其余（渲染跳过列表、只替换 `package.json` 与 `README.md` 的 `__PROJECT_NAME__`、模板禁止 `file:`、默认入口 `src/index.ts` 优先回退 `src/app.ts`、`--no-install`、安装失败退出码 2、渲染失败退出码 3）与实现一致。

## 1. 现状

| 项目 | 现状 |
|---|---|
| 二进制 | `elymono`，直接指向 `./src/cli.ts`（Bun shebang） |
| 命令 | `create <name>`、`dev [entry]`、`build [entry] [--compile]`、`start [entry]` |
| 依赖 | 仅 `@elymono/core`（`file:../core`），无 commander / inquirer / chalk |
| 模板来源 | `src/commands/create.ts` 内的字符串常量 |
| `template/` 目录 | 存在但为空 |
| 依赖安装 | 不执行，只打印 "Next steps" |
| 模板选择 | 无 |
| 项目根检测 | 向上最多 10 层查找含 `@elymono/core` 依赖或 `elymono` 前缀包名的 `package.json` |

保留：零外部依赖、手动 argv 解析、项目根检测逻辑、`dev` / `build` / `start` 的参数与行为。

## 2. 目标结构

```text
cli-elysia/
├── src/
│   ├── cli.ts
│   ├── version.ts              # 由 version-sync 生成
│   ├── commands/
│   │   ├── create.ts           # 参数解析 + 流程编排
│   │   ├── dev.ts              # 不变（除默认入口解析）
│   │   ├── build.ts            # 不变（除默认入口解析）
│   │   └── start.ts            # 不变（除默认入口解析）
│   ├── templates/
│   │   ├── registry.ts         # 模板元数据
│   │   ├── render.ts           # 复制 + 占位符替换
│   │   ├── prompt.ts           # 交互式提问
│   │   ├── install.ts          # bun install
│   │   └── env.ts              # .env 生成（仅 fullstack）
│   └── utils/
│       ├── project.ts          # 不变
│       └── entry.ts            # 默认入口解析
├── template/
│   ├── api/
│   └── fullstack/
├── package.json
└── tsconfig.json
```

模板是真实文件，不再写在 TypeScript 字符串里。

## 3. `create` 命令

### 3.1 用法

```bash
elymono create [name] [options]
```

| 参数 | 说明 |
|---|---|
| `name` | 项目名，同时作为默认目标目录和 package.json 的 `name` |
| `--template <base>` | 指定模板（当前只有 `base`） |
| `--dir <path>` | 目标目录，缺省为 `./<name>` |
| `--no-install` | 不执行 `bun install` |
| `--yes`, `-y` | 非交互，使用默认值 |
| `-h`, `--help` | 帮助 |

### 3.2 交互与非交互

| 情况 | 行为 |
|---|---|
| 给了 `name` 和 `--template` | 完全非交互 |
| 给了 `--yes` | 非交互，模板缺省 `base`，名称缺省为模板的 `defaultProjectName` |
| 缺 `name` 或缺 `--template`，且 stdin 是 TTY | 交互提问：先选模板，再输入名称 |
| 缺 `name` 或缺 `--template`，且 stdin 不是 TTY | 报错退出，提示显式传参或使用 `--yes`（CI 场景） |

交互输出：

```text
? Select a template

❯ API Starter          Minimal API with Core, Logger, config and health check
  Fullstack Backend    Core, Logger, Better Auth, Drizzle ORM and SQLite

? Project name (my-api):
```

实现使用 Bun 内置的 `Bun.prompt`，不引入第三方 prompt 库。TTY 判定使用 `process.stdin.isTTY`。`Bun.prompt` 在非 TTY 下的行为需要在实施时验证。

### 3.3 名称校验

项目名必须符合 npm 包名规则：

- 长度 ≤ 214
- 小写字母、数字、`-`、`_`、`.`；可带一个 scope（`@scope/name`）
- 不以 `.` 或 `_` 开头
- 不含 `..`（现有校验保留）

校验失败给出具体原因和示例，退出码 1。

### 3.4 目标目录

```text
targetDir = --dir ? resolve(cwd, --dir) : resolve(cwd, name)
```

| 目标目录状态 | 行为 |
|---|---|
| 不存在 | 创建 |
| 存在且为空 | 使用 |
| 存在且非空 | 报错，列出第一个冲突项，退出码 1 |

第一版**不提供 `--force`**。覆盖用户已有目录属于破坏性操作，不在模板脚手架的职责内。

### 3.5 渲染

1. 递归复制模板目录到 `targetDir`。
2. 包含隐藏文件（`.env.example`、`.gitignore`）。
3. 跳过：`node_modules`、`.git`、`bun.lock`、`bun.lockb`、`*.log`、`.DS_Store`。
4. 仅在 `package.json` 和 `README.md` 两个文件中替换 `__PROJECT_NAME__`。

只在这两个文件里做替换，不做全目录字符串替换 —— 避免误伤代码内容。替换后断言：两个文件中不再包含 `__PROJECT_NAME__`，且 `package.json` 能被 `JSON.parse`。

5. 模板源目录不得包含 `file:` 字符串。渲染前检查，命中则报内部错误（退出码 3）。

### 3.6 `.env` 生成（仅 fullstack）

从 `.env.example` 生成 `.env`，并写入随机 `AUTH_SECRET`（`crypto.getRandomValues` 生成，base64url，≥ 32 字符）。输出中提示：

```text
Generated .env with a development AUTH_SECRET.
Replace it with a stable secret before deploying.
```

其他变量保持 `.env.example` 的默认值。

### 3.7 安装依赖

除非 `--no-install`，在 `targetDir` 执行 `bun install`，stdio 继承。失败时：

- 保留已生成的文件
- 打印错误输出与手动安装命令
- 退出码 2

### 3.8 成功输出

```text
Created my-app from template "Fullstack Backend".

Next steps:
  cd my-app
  bun dev

Database:
  bun run db:generate   # after changing src/database/schema
  bun run db:migrate    # run migrations as a separate job (production)
```

API Starter 不打印 Database 段。

### 3.9 退出码

| 退出码 | 含义 |
|---|---|
| 0 | 成功 |
| 1 | 用法或校验错误（未知模板、非法名称、目录非空、未知参数） |
| 2 | 项目已生成，但 `bun install` 失败 |
| 3 | 内部错误（模板缺失、模板含非法内容、写入失败） |

## 4. 模板注册表

```ts
// src/templates/registry.ts
export type TemplateId = 'api' | 'fullstack'

export interface TemplateDefinition {
  id: TemplateId
  name: string
  description: string
  defaultProjectName: string
  /** 模板目录的绝对路径 */
  dir: string
  /** 成功后打印的附加提示 */
  notes: readonly string[]
}

export const TEMPLATES: readonly TemplateDefinition[]

export function findTemplate(id: string): TemplateDefinition | undefined
```

`dir` 由 `import.meta.dir` 推导（`../../template/<id>`）。CLI 以 TypeScript 源码形式发布和运行，路径解析在本地与 npm 安装后一致。

## 5. `bun create @elymono/stack`

`bun create <template>` 的解析规则：`@scope/name` → `@scope/create-name`，`foo` → `create-foo`。
所以 `bun create @elymono/stack` 会去找 npm 包 **`@elymono/create-stack`**——CLI 包直接用这个包名发布，不需要额外的转发包。

- 包名：`@elymono/create-stack`
- bin：`elymono`（`bun create` 只认包名，bin 名不影响解析）
- 入口：`src/cli.ts` 顶层调用 `cli.run()`，无需为 `bun create` 单独导出 `main()`

### 5.1 目标体验

```bash
bun create @elymono/stack                                # 交互
bun create @elymono/stack my-api --template base         # 非交互
bun create @elymono/stack my-app --stack saas            # SaaS 起步
bun create @elymono/stack my-app --stack saas --no-install
```

`bun create` 会把 destination 和 flags 原样传给 bin，因此 CLI 的参数解析不需要为 `bun create` 做特殊处理。

npm 上 `@elymono` scope 当前未被占用（registry 查询返回 404），scope 归属只能在发布时最终确认。

## 6. 发布包内容

`@elymono/create-stack`：

```json
{
  "files": ["src", "template", "README.md"],
  "bin": { "elymono": "./src/cli.ts" },
  "publishConfig": { "access": "public" }
}
```

已实测：`npm pack` 会包含 `files` 条目下的嵌套 `package.json` 与隐藏文件，模板目录可以原样打包，不需要把模板 manifest 改名为 `.tpl`。

## 7. 不做的事

| 不做 | 理由 |
|---|---|
| 重写 `dev` / `build` / `start` | 现有行为可用 |
| 引入 commander / inquirer / chalk | 保持零依赖 |
| 模板变量引擎、条件渲染 | 两个模板都是完整成品，不需要 |
| 远程模板下载 | 模板随 CLI 发布，保证版本一致 |
| `--force` 覆盖目录 | 破坏性操作 |
| `--dev-link` 之类注入本地路径的参数 | 本地验证由仓库脚本处理（见 §8），正式模板和 CLI 都不感知本地路径 |
| 自动 `git init` | 用户自行决定 |

## 8. 测试设计

### 8.1 单元测试（`bun test`，不联网）

| 用例 | 断言 |
|---|---|
| 模板注册表 | 两个模板，`dir` 存在，包含 `package.json`、`tsconfig.json`、`README.md`、`.env.example`、`.gitignore` |
| 模板内容规则 | 无 `file:`、无 `any`、无 `require(`、官方包依赖为 `^0.2.0` 范围 |
| 名称校验 | 合法 / 非法用例表 |
| 渲染 | 隐藏文件被复制；`__PROJECT_NAME__` 被替换；其他文件逐字节不变；跳过列表生效 |
| 目标目录 | 空目录可用；非空目录退出码 1 |
| 参数解析 | `--template` 未知 → 1；非 TTY 缺参 → 1；`--yes` → 0 |
| 入口解析 | `src/index.ts` 优先，回退 `src/app.ts`，显式参数优先 |
| 项目根检测 | 回归现有行为 |

### 8.2 生成测试（`bun run verify:templates`，联网）

必须通过 CLI 真实生成项目，不能在模板目录里直接跑。

本地模式下，测试脚本在**生成后的临时项目**里追加 `overrides` 指向本地官方包（见 `PACKAGE_VERSION_STRATEGY.md` §8.1）。脚本同时断言模板源目录不含 `file:`、生成项目除 `overrides` 外不含 `file:`。

