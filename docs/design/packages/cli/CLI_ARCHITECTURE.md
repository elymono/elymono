# CLI Architecture

> 状态：已过期。本文描述的是最初的零依赖内嵌模板 CLI（`create`/`dev`/`build`/`start`），已被 `@visulima/cerebro` + 远程模板仓库 + 模块体系取代。当前实现以 `packages/cli/src` 为准，详见 `docs/design/CLI_TEMPLATE_DESIGN.md` §0。

## 概述

Elymono CLI (`@elymono/create-stack`) 提供最小开发者工作流命令，完全基于 Bun 原生能力。

## 设计原则

1. **零外部依赖**：不引入 commander/yargs/inquirer 等 CLI 框架
2. **Bun 原生**：参数用 `process.argv`，构建用 `bun build`，开发用 `bun --watch`
3. **独立于 Core**：CLI 不导入 `@elymono/core` 运行时，避免循环依赖
4. **模板内嵌**：项目模板作为字符串常量嵌入 CLI 代码

## 命令

### `elymono create <name>`

从内嵌模板创建新项目。

- 验证名称合法性（拒绝 `..`）
- 检查目标目录不存在
- 生成完整目录结构：`src/`, `src/modules/`, `config/`
- 生成所有配置文件：`package.json`, `tsconfig.json`, `.env.example`
- 生成示例模块和入口文件

### `elymono dev [entry]`

启动开发服务器。

- 默认入口：`src/app.ts`
- 使用 `bun --watch` 实现热重载
- 自动设置 `NODE_ENV=development`
- 继承父进程 stdio

### `elymono build [entry] [--compile]`

生产构建。

- 默认入口：`src/app.ts`
- 输出目录：`dist/`
- 默认模式：`bun build --target bun --production`
- `--compile` 模式：生成独立可执行文件
- 自动设置 `NODE_ENV=production`

### `elymono start [entry]`

启动生产服务器。

- 优先查找编译后的二进制 `dist/app`
- 其次查找打包后的 JS `dist/app.js`
- 支持指定自定义入口
- 自动设置 `NODE_ENV=production`

## 项目根目录识别

`findProjectRoot()` 从 cwd 向上搜索包含 `@elymono/core` 依赖的 `package.json`。最多搜索 10 级。

## 包结构

```
packages/cli/
├── src/
│   ├── cli.ts              ← 主入口 + 参数分发
│   ├── commands/
│   │   ├── create.ts       ← create 命令 + 模板生成器
│   │   ├── dev.ts          ← dev 命令
│   │   ├── build.ts        ← build 命令
│   │   └── start.ts        ← start 命令
│   └── utils/
│       └── project.ts      ← 项目根目录检测
├── tests/
│   └── cli.test.ts         ← 9 tests
├── package.json
└── tsconfig.json
```

## 模板内容

生成的项目包含：

| 文件 | 用途 |
|------|------|
| `src/app.ts` | 应用入口，defineApp + signal handlers |
| `src/modules/hello.ts` | 示例模块（provider + route） |
| `config/default.ts` | 默认配置 |
| `config/development.ts` | 开发环境覆盖 |
| `config/production.ts` | 生产环境覆盖 |
| `.env.example` | 环境变量模板 |
| `package.json` | ESM + scripts (dev/build/start) |
| `tsconfig.json` | strict + bundler resolution |

所有模板使用真实的 Elymono API，无伪代码。
