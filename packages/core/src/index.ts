// ============================================================
// @elymono/core — Public API
// ============================================================

export {
  defineApp,
  AppState,
  type AppOptions,
  type AppHandle,
  type AnyAppHandle,
  type AppContainer,
  type TypedScope,
} from './application.js'
export { diScope, type DiPlugin, type DiScope } from './di.js'
export { defineModule, sortModules, type AppModule, type RegistryOf, type ConfigProviderEntry } from './module.js'
export { createEventBus, EVENT_BUS_KEY, type EventBus, type EventHandler, type ModuleEvents, type EventPublishes, type EventSubscribeEntry, InMemoryEventBus, EventDispatchError, createOutbox, OUTBOX_KEY, type Outbox, type OutboxEntry, InMemoryOutbox } from './events.js'
export { defineProvider, type ProviderDef, type AnyProviderDef } from './provider.js'
export type {
  ProviderRegistry,
  RegistryEntry,
  ProviderKeyOf,
  ProviderValueOf,
  ProviderIsAsync,
  ProviderLifetimeOf,
  ProviderDepsOf,
  ProviderEntryOf,
  SyncRegistryKeys,
  RegistryKeys,
  RegistryValueAt,
  MissingDeps,
  DuplicateProviderKeys,
} from './registry.js'
export {
  loadConfig,
  loadConfigSync,
  deepMerge,
  ConfigValidationError,
  ServerConfigSchema,
  type AppConfig,
  type ServerConfig,
  type DefaultScopeInputs,
  type ConfigLoadOptions,
  type ConfigResult,
} from './config.js'
