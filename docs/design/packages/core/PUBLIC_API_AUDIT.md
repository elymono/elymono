# Public API Audit

## 公开 API 清单

### @elymono/core

| 导出 | 类型 | 分类 | 状态 |
|------|------|------|------|
| `defineApp` | function | Application | ✅ 稳定 |
| `AppState` | enum | Application | ✅ 稳定 |
| `AppOptions` | interface | Application | ✅ 稳定 |
| `AppHandle` | interface | Application | ✅ 稳定 |
| `AnyAppHandle` | type | Application | ✅ 稳定（宽化的 handle，`container.get` 返回 `unknown`） |
| `AppContainer` | interface | Application | ✅ 稳定 |
| `TypedScope` | type | Application | ✅ 稳定 |
| `diScope` | function (type plugin) | DI | ✅ 稳定（`diScope<Services>()`，no-op 运行时） |
| `DiPlugin` / `DiScope` | type | DI | ✅ 稳定 |
| `defineModule` | function | Module | ✅ 稳定 |
| `sortModules` | function | Module | ⚠️ 可考虑内部化 |
| `AppModule` | interface | Module | ✅ 稳定 |
| `RegistryOf` / `ConfigProviderEntry` | type | Module | ✅ 稳定 |
| `defineProvider` | function | Provider | ✅ 稳定 |
| `ProviderDef` / `AnyProviderDef` | interface / type | Provider | ✅ 稳定 |
| `ProviderRegistry` / `RegistryEntry` / `ProviderKeyOf` / `ProviderValueOf` / `ProviderIsAsync` / `ProviderLifetimeOf` / `ProviderDepsOf` / `ProviderEntryOf` / `SyncRegistryKeys` / `RegistryKeys` / `RegistryValueAt` / `MissingDeps` / `DuplicateProviderKeys` | type | Registry | ✅ 稳定（类型层，运行时无导出值） |
| `createEventBus` / `EVENT_BUS_KEY` / `InMemoryEventBus` / `EventDispatchError` | function / const / class | Event | ✅ 稳定 |
| `EventBus` / `EventHandler` / `ModuleEvents` / `EventPublishes` / `EventSubscribeEntry` | type | Event | ✅ 稳定 |
| `createOutbox` / `OUTBOX_KEY` / `Outbox` / `OutboxEntry` / `InMemoryOutbox` | function / const / type / class | Outbox | ✅ 稳定 |
| `loadConfig` | function (async) | Config | ✅ 稳定 |
| `loadConfigSync` | function (sync) | Config | ✅ 稳定（向后兼容） |
| `deepMerge` | function | Config | ⚠️ 工具函数，可保留 |
| `ConfigValidationError` | class | Config | ✅ 稳定 |
| `ServerConfigSchema` | const (TypeBox) | Config | ✅ 稳定 |
| `AppConfig` | interface | Config | ✅ 稳定 |
| `ServerConfig` | interface | Config | ✅ 稳定 |
| `DefaultScopeInputs` | interface | Config | ✅ 稳定 |
| `ConfigLoadOptions` | interface | Config | ✅ 稳定 |
| `ConfigResult` | interface | Config | ✅ 稳定 |

### 内部实现（不导出）

| 符号 | 文件 | 说明 |
|------|------|------|
| `RegistrationMethods` | application.ts | InferDI 桥接接口 |
| `registerProvider` | application.ts | 动态注册辅助函数 |
| `BivariantFactory` | provider.ts | 双变函数类型 |
| `BivariantAsyncFactory` | provider.ts | 双变异步函数类型 |
| `BivariantClass` | provider.ts | 双变构造函数类型 |
| `tryImportConfig` | config.ts | 配置文件导入 |
| `extractEnvOverrides` | config.ts | 环境变量提取 |
| `validateConfig` | config.ts | Schema 校验 |

### 清理项（已修复）

| 问题 | 修复 |
|------|------|
| config.ts 导入未使用的 `AnyElysia` | ✅ 移除 |
| config.ts 导入未使用的 `Static` | ✅ 移除 |
| application.ts 导入未使用的 `loadConfigSync` | ✅ 移除 |

## 审计结论

1. **无循环依赖**：module → provider, application → module + provider + config, config 独立
2. **无不必要类型泄漏**：Bivariant* 类型未导出，RegistrationMethods 未导出
3. **无职责重复**：每个导出有明确单一用途
4. **sortModules 可保留**：虽然主要是内部使用，但对测试和高级场景有价值
5. **公共 API 表面合理**：导出覆盖了所有框架概念（Application / Module / Provider / Registry / Event / Outbox / Config / DI 类型插件）；2027-01-02 增补了 `diScope`、Registry/Event/Outbox 相关导出
6. **类型断言边界清晰**：仅在 registerProvider 内部（unknown → RegistrationMethods）和 Elysia adapter 桥接处
