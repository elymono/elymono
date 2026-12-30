确定的方向：**Contract 定义接口契约，Server 使用 Elysia 实现接口，InferDI 作为 Core 内部 DI 引擎，Event System 作为 Core 的模块协作基础设施。**

# **Elymono Module 架构设计方案**

## **一、整体架构**

Elymono 由六个主要部分组成：

**Elymono Core**

Application、Module、Provider、配置、依赖协调、生命周期

**InferDI**

实例创建、依赖注入、Container

**Event System**

事件发布、订阅、分发

**Elysia Adapter**

HTTP 应用装配

**Worker**

后台任务执行

**CLI / Gen**

开发期模块发现、静态入口生成、代码生成

各部分职责：

| 组件           | 职责                                     |
| ------------ | -------------------------------------- |
| Elymono Core | 管理 Application、Module、Provider、配置和生命周期 |
| InferDI      | 实际创建、注册、解析 Provider，管理依赖注入             |
| Event System | 模块事件契约、发布、订阅、分发和可靠投递                   |
| Elysia       | HTTP、路由、请求生命周期、WebSocket               |
| Worker       | 后台任务和异步事件消费                            |
| CLI / Gen    | 开发期发现、静态入口生成和代码生成                      |

核心原则：

- Elymono 管 Module。
- InferDI 管依赖注入。
- Elysia 管 HTTP。
- Event System 管模块协作。
- Worker 管后台执行。

## **二、Module 目录结构**

统一采用 `contract / server / web` 三层结构。

```plaintext
modules/
├── auth/
│   ├── contract/
│   │   ├── index.ts
│   │   ├── routes.ts
│   │   └── events.ts
│   │
│   ├── server/
│   │   ├── index.ts
│   │   ├── auth.routes.ts
│   │   ├── auth.service.ts
│   │   └── auth.events.ts
│   │
│   ├── web/
│   │   ├── index.ts
│   │   └── auth.client.ts
│   │
│   └── module.ts
│
└── organization/
    ├── contract/
    │   ├── index.ts
    │   ├── routes.ts
    │   └── events.ts
    │
    ├── server/
    │   ├── index.ts
    │   ├── organization.routes.ts
    │   ├── organization.service.ts
    │   └── organization.events.ts
    │
    ├── web/
    │   └── index.ts
    │
    └── module.ts
```

这三个文件是把 Contract 按职责拆分，避免所有接口定义都堆在 `index.ts` 里。

它们分别是：

## **1.&#x20;**`routes.ts`**&#x20;—— HTTP 接口契约**

定义模块对外提供的 HTTP 接口所使用的数据结构。

例如 Auth 登录：

```typescript
// contract/routes.ts

import { t } from 'elysia';

export const signIn = {
  body: t.Object({
    email: t.String({ format: 'email' }),
    password: t.String(),
  }),

  response: t.Object({
    token: t.String(),
  }),
};
```

它描述：

- 请求需要什么数据。
- 响应返回什么数据。
- 请求和响应的数据类型。

它不负责实现 HTTP Handler。

## **2.&#x20;**`events.ts`**&#x20;—— 事件契约**

定义模块发布的事件及其 Payload Schema。

例如用户注册成功：

```typescript
// contract/events.ts

import { t } from 'elysia';

export const UserCreatedSchema = t.Object({
  userId: t.String(),
  email: t.String(),
});

export type UserCreated = typeof UserCreatedSchema.static;
```

其他模块可以使用这个 Schema 订阅事件。

它不负责发布事件，也不负责处理事件。

## **3.&#x20;**`index.ts`**&#x20;—— 统一导出入口**

统一导出 Contract 中的公开内容：

```typescript
// contract/index.ts

export * from './routes';
export * from './events';
```

其他模块就可以：

```typescript
import {
  signIn,
  UserCreatedSchema,
} from '../contract';
```

## **三个文件的关系**

**contract/index.ts**

统一公开出口

**routes.ts**

HTTP 请求与响应契约

**events.ts**

事件名称与 Payload 契约

## **我的建议**

目前可以先采用这三个文件，但不要把它们变成强制目录结构。

模块规模小时：

```plaintext
contract/
└── index.ts
```

模块规模变大时：

```plaintext
contract/
├── index.ts
├── routes.ts
└── events.ts
```


### **2.1 Contract：模块对外契约**

Contract 是模块公开的接口定义层。

负责：

- HTTP 请求契约。
- HTTP 响应契约。
- TypeBox Schema。
- 共享 TypeScript 类型。
- 领域事件名称和 Payload Schema。

例如：

```typescript
// modules/auth/contract/routes.ts

import { t } from 'elysia';

export const signInContract = {
  body: t.Object({
    email: t.String({ format: 'email' }),
    password: t.String(),
  }),

  response: t.Object({
    token: t.String(),
  }),
};

export type SignInInput = typeof signInContract.body.static;
export type SignInOutput = typeof signInContract.response.static;
```

Contract 定义的是接口约定，而不是接口的实际执行。

它不负责：

- 创建 Elysia 应用。
- 实现 HTTP Handler。
- 执行业务逻辑。
- 创建 Provider 实例。

**Contract 是契约来源，Server 和 Web 分别实现、消费这些契约。**

### **2.2 Server：服务端实现**

Server 是模块的服务端实现层。

负责：

- Elysia 原生路由实现。
- 业务 Service。
- Provider 实现。
- 事件发布。
- 事件订阅处理。
- 服务端功能组合。

例如：

```typescript
// modules/auth/server/auth.routes.ts

import { Elysia } from 'elysia';
import { signInContract } from '../contract/routes';

export const authRoutes = new Elysia({
  name: 'auth.routes',
})
  .post('/auth/sign-in', async ({ body }) => {
    // 实际登录逻辑
  }, {
    body: signInContract.body,
    response: signInContract.response,
  });
```

保留 Elysia 的原生链式 API：

```typescript
new Elysia()
  .use(...)
  .decorate(...)
  .derive(...)
  .guard(...)
  .get(...)
  .post(...)
  .group(...)
  .onBeforeHandle(...);
```

不重新设计 Elymono 自己的 Route DSL。

### **2.3 Web：前端实现**

Web 是模块的前端实现层。

负责：

- Web UI。
- 页面和交互。
- API Client。
- 前端业务逻辑。
- 使用 Contract 中的类型和 Schema。

Web 依赖公开 Contract，不依赖 Server 的内部实现。

### **2.4 Module：模块声明**

`module.ts` 是模块的声明入口。

使用 `defineModule()` 声明：

- Module Manifest。
- 模块依赖关系。
- Provider 提供关系。
- Provider 需求关系。
- 事件发布声明。
- 事件订阅声明。
- Server 入口及模块装配元信息。

例如：

```typescript
// modules/auth/module.ts

import { defineModule } from '@elymono/core';
import { UserCreatedSchema } from './contract/events';

export default defineModule({
  manifest,

  events: {
    publishes: {
      'auth.user.created': UserCreatedSchema,
    },
  },
});
```

这里展示的是设计方向，具体 API 字段需要结合现有源码确定。

Module 不负责：

- 声明 HTTP 路由。
- 编写业务实现。
- 手动创建 DI Container。
- 手动连接其他模块。
- 编写通用 `setup(ctx)`。

**Module 描述模块是什么、提供什么、需要什么；Core 负责将它们连接起来。**

## **三、HTTP 路由契约设计**

这是我们刚刚调整的重点。

采用：

**Contract 定义接口，Server 使用 Elysia 实现接口。**

例如：

Contract

**接口定义**

```typescript
export const signInContract = {
  body: t.Object({
    email: t.String({ format: 'email' }),
    password: t.String(),
  }),
  response: t.Object({
    token: t.String(),
  }),
};
```

**Server**

Elysia Handler 实现请求和响应

**Web**

根据契约构建 API Client 和 UI

这样做有几个好处：

1. 请求和响应类型只有一个来源。
2. Web 和 Server 使用同一份 Schema。
3. Server 仍然拥有完整的 Elysia 原生能力。
4. 不需要维护两套 HTTP 路由 DSL。

需要明确：Contract 的 `routes.ts` 是接口契约集合，不是完整的路由注册器。路径、HTTP Method 等路由元数据是否也放入 Contract，应根据 Web 客户端生成和接口发现的实际需求决定，不必为了抽象而重复定义。

## **四、Provider 依赖注入系统**

Provider 解决模块之间的同步能力依赖。

例如：

- Auth 需要 Database。
- Organization 需要 Auth 提供的身份查询能力。
- 业务模块需要 Logger。
- 其他模块需要 Cache。

### **4.1 职责划分**

| 部分          | 职责                           |
| ----------- | ---------------------------- |
| Module      | 声明提供和需要的 Provider            |
| 类型注册系统      | 记录 Provider Key、Value、Deps   |
| Application | 汇总模块信息、校验依赖图                 |
| InferDI     | 创建实例、注册 Provider、注入依赖、管理生命周期 |

### **4.2 工作流程**

```plaintext
Module 声明 Provider
        │
        ▼
Elymono 类型注册系统
        │
        ▼
Application 汇总模块
        │
        ▼
Dependency Resolver
        │
        ▼
InferDI Container
        │
        ├── Provider 注册
        ├── 实例创建
        ├── 依赖注入
        └── 资源释放
```

InferDI 只作为 Core 内部使用的引擎。

模块开发者不需要直接创建 InferDI Container，也不应该被迫使用 InferDI 的底层 API。

这样以后即使替换 DI 实现，也不需要让所有 Elymono 模块跟着修改。

## **五、Event System 模块事件系统**

Event System 是 Elymono Core 的基础能力。

它负责模块之间的异步通知和业务协作。

### **5.1 为什么需要事件**

假设用户注册成功后，需要：

- Organization 创建默认组织。
- Mailer 发送欢迎邮件。
- Settings 初始化用户设置。
- Analytics 记录注册行为。

如果 Auth 直接调用这些模块的服务，Auth 就必须知道其他模块的内部实现。

模块越多，耦合越严重。

采用事件之后：

Auth 只发布：

`auth.user.created`

其他模块自行订阅并处理。

Auth 不需要知道谁在订阅。

### **5.2 事件职责**

| 部分       | 职责                     |
| -------- | ---------------------- |
| Contract | 定义事件名称和 Payload Schema |
| Module   | 声明发布和订阅关系              |
| Server   | 实际发布事件、实现 Handler      |
| Core     | 发现关系、建立订阅、管理分发         |
| Worker   | 执行后台事件任务               |

### **5.3 事件契约**

```typescript
// modules/auth/contract/events.ts

import { t } from 'elysia';

export const UserCreatedSchema = t.Object({
  userId: t.String(),
  email: t.String(),
});

export type UserCreated = typeof UserCreatedSchema.static;
```

Auth Module：

```typescript
export default defineModule({
  manifest,

  events: {
    publishes: {
      'auth.user.created': UserCreatedSchema,
    },
  },
});
```

Auth Service：

```typescript
export class AuthService {
  constructor(
    private readonly db: Database,
    private readonly events: EventBus,
  ) {}

  async register(input: RegisterInput) {
    const user = await this.db.createUser(input);

    await this.events.emit('auth.user.created', {
      userId: user.id,
      email: user.email,
    });

    return user;
  }
}
```

Organization Module 声明订阅关系，在 Server 中实现事件处理逻辑。

订阅 Handler 的绑定形式需要在 API 设计阶段确定，不直接把未经验证的 `Class.prototype.method` 形式定为最终方案。

### **5.4 可靠投递**

生产环境 Event System 应支持：

- Payload Schema 校验。
- 独立订阅者分发。
- 订阅者失败隔离。
- 重试机制。
- 幂等处理。
- 持久化事件队列。
- Worker 后台消费。
- 数据库事务与事件投递一致性（例如 Outbox）。

开发和测试环境可以使用 InMemory Adapter，生产环境采用持久化 Adapter。

### **5.5 Provider 和 Event 不可互相替代**

| 场景           | 方式             |
| ------------ | -------------- |
| 获取数据库        | Provider       |
| 查询用户身份并返回结果  | Provider       |
| 用户注册成功通知其他模块 | Event          |
| 订单创建后通知库存模块  | Event          |
| HTTP 请求与响应   | Elysia         |
| 后台异步任务       | Event + Worker |

不是所有跨模块调用都必须使用事件。

同步能力依赖使用 Provider，跨模块业务通知优先使用 Event。

## **六、Elysia Adapter**

Elysia 是 Elymono 的 HTTP Runtime。

每个模块可以拥有独立的 Elysia 插件或实例。

例如：

```typescript
// modules/auth/server/index.ts

import { Elysia } from 'elysia';
import { authRoutes } from './auth.routes';

export const authServer = new Elysia({
  name: 'auth',
}).use(authRoutes);
```

Organization 也可以有自己的 Server：

```typescript
// modules/organization/server/index.ts

export const organizationServer = new Elysia({
  name: 'organization',
})
  .get('/organizations', () => {
    // ...
  });
```

Core 自动发现并装配这些 Server。

最终效果：

```typescript
const app = new Elysia()
  .use(authServer)
  .use(organizationServer);
```

这只是装配效果，模块作者不需要手动组合所有模块。

Elysia 的路由、Hook、Plugin、WebSocket 等能力全部保留。

## **七、Application 生命周期**

应用启动由 Core 统一协调。

```plaintext
Application.start()
       │
       ▼
Module Loader
       │
       ▼
发现并加载模块
       │
       ▼
类型注册与 Provider 汇总
       │
       ▼
Dependency Resolver
       │
       ▼
InferDI Container
       │
       ├── 注册 Provider
       └── 创建实例
       │
       ▼
Event System
       │
       ├── 收集事件契约
       └── 建立订阅关系
       │
       ▼
Elysia Adapter
       │
       └── 装配模块 Server
       │
       ▼
Worker
       │
       └── 启动后台任务
       │
       ▼
Application Ready
```

关闭时由 Core 协调：

1. 停止接收新任务。
2. 停止或排空 Worker。
3. 关闭事件消费者。
4. 释放模块资源。
5. 由 InferDI 释放 Provider 实例。

实际顺序应根据各组件的生命周期依赖关系确定。

## **八、CLI / Gen**

CLI / Gen 属于开发期工具，不参与运行时 DI。

负责：

- 模块发现。
- 静态入口生成。
- 模块代码生成。
- 项目脚手架。
- 构建期检查。

例如自动生成模块入口：

```typescript
export { default as authModule } from './auth/module';
export { default as organizationModule } from './organization/module';
```

运行时由 Core 加载模块，CLI / Gen 不负责创建 Provider 或管理 Container。

## **九、最终设计原则**

1. Elymono Core 管理 Module、Application 和生命周期。
2. InferDI 只作为 Core 内部 DI 引擎。
3. 类型注册系统记录 Provider 类型和依赖元数据。
4. Application 负责汇总模块并校验依赖图。
5. Contract 定义 HTTP 请求、响应、事件和共享类型。
6. Server 实现 Elysia 路由、业务服务、Provider 和事件处理。
7. Web 使用公开 Contract 实现客户端和前端功能。
8. Module 使用 `defineModule()` 声明模块关系和事件关系。
9. 不引入通用 `setup(ctx)`。
10. 不重造 Elysia Route DSL。
11. Event System 是 Core 的基础能力。
12. Provider 解决同步能力依赖，Event 解决异步模块协作。
13. Worker 负责后台任务执行。
14. 尽量复用 Elysia 和 InferDI 已有能力，不重复造轮子。

**最终定位：**

Elysia 管 HTTP，Elymono 管 Module，InferDI 管依赖注入，Event System 管模块协作，Worker 管后台执行。

## **十、版本发布流程**

统一使用以下发布流程：

```bash
bun run version:bump --write

git commit -am "chore: release ..."

bun run publish:packages
```

步骤：

1. `version:bump --write`：更新版本号和相关版本文件。
2. `git commit`：提交 Release 版本变更。
3. `publish:packages`：发布官方包。

版本策略：

- 正式版：`YYYY.M.D`
- 同日预发布版：`YYYY.M.D-N`
- Release Candidate：`YYYY.M.D-rc.N`

所有官方包保持版本同步，`versions.json` 是版本信息的单一来源，官方内部依赖使用精确版本号。

发布前应确保构建、测试、版本同步和包发布检查通过。

## **最终需要坚持的架构边界**

**Contract**

定义接口是什么、数据是什么、事件是什么。

**Server**

使用 Elysia 实现接口，使用 Provider 完成业务能力，发布和处理事件。

**Module**

声明模块提供什么、需要什么、参与哪些事件。

**Core**

自动发现模块、校验关系、装配系统。

**InferDI**

在 Core 内部真正创建和管理依赖实例。

