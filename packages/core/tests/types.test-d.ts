// Compile-time checks for the type-level Provider Registry.
// `bun test` does not run this file; `tsc --noEmit` checks it.
import { defineApp } from '../src/application.js'
import { defineModule } from '../src/module.js'
import { defineProvider } from '../src/provider.js'
import type { MissingDeps, ProviderIsAsync, RegistryOf, RegistryValueAt } from '../src/index.js'

// ─── defineProvider keeps key / value / deps literals ───────
const configProvider = defineProvider({
  key: 'app.config',
  useValue: { hello: { greeting: 'Hi' } },
})
const loggerProvider = defineProvider({
  key: 'logger.instance',
  useValue: { info: (_message: string): void => {} },
})
const helloProvider = defineProvider({
  key: 'hello.service',
  deps: ['app.config', 'logger.instance'] as const,
  scope: 'singleton',
  useFactory: () => ({ greet: (name?: string): string => name ?? 'hi' }),
})
const storeProvider = defineProvider({
  key: 'database.store',
  scope: 'singleton',
  deps: [] as const,
  useAsyncFactory: async () => ({ get: (): number => 1 }),
})

type Assert<T extends true> = T
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false

type _key = Assert<Equal<typeof configProvider['key'], 'app.config'>>
type _value = Assert<Equal<NonNullable<typeof helloProvider['__value']>, { greet: (name?: string) => string }>>
type _deps = Assert<Equal<NonNullable<typeof helloProvider['deps']>[number], 'app.config' | 'logger.instance'>>
type _storeValue = NonNullable<typeof storeProvider['__value']>
type _storeAsync = NonNullable<typeof storeProvider['__async']>
type _helloAsync = Exclude<typeof helloProvider['__async'], undefined>

// ─── modules & application container ────────────────────────
const ConfigModule = defineModule({ name: 'config', providers: [configProvider, loggerProvider] })
const HelloModule = defineModule({ name: 'hello', providers: [helloProvider] })
const StoreModule = defineModule({ name: 'store', providers: [storeProvider] })

const app = defineApp({
  modules: [ConfigModule, HelloModule, StoreModule],
  config: { server: { port: 0 } },
})

const container = app.container

// typed get
const hello = container.get('hello.service')
const greeting: string = hello.greet('world')

// typed getAsync (async provider also works with getAsync for sync ones)
const config = container.get('app.config')
const maybeGreeting: string | undefined = config.hello?.greeting
const store = container.getAsync('database.store')
const ready: Promise<{ get: () => number }> = store

// negative checks (kept for `tsc --noEmit`; `@ts-expect-error` requires an error)
// unknown provider key is rejected (no overload accepts a key outside the registry)
// @ts-expect-error unknown provider key
container.get('missing')
// async-only keys are rejected by sync get (no matching overload)
const asyncKey: 'database.store' = 'database.store'
// @ts-expect-error database.store is async-only; use getAsync
container.get(asyncKey)
// @ts-expect-error direct literal is rejected too
container.get('database.store')
// @ts-expect-error value type differs
const wrong: number = hello.greet('x')

// ─── compile-time registry validation ───────────────────────
// async provider without the internal hint is still async (check via getAsync)
type _assertStoreAsyncKey = Assert<Equal<RegistryValueAt<RegistryOf<[typeof StoreModule]>, 'database.store'>, { get: () => number }>>

const brokenProvider = defineProvider({ key: 'x.service', deps: ['unknown.key'], useFactory: () => 1 })
const brokenModule = defineModule({ name: 'broken', providers: [brokenProvider] })
// @ts-expect-error missing dependency: 'unknown.key' is declared by no module
defineApp({ modules: [brokenModule] })

const dupProviderA = defineProvider({ key: 'dup.key', useValue: 1 })
const dupProviderB = defineProvider({ key: 'dup.key', useValue: 2 })
const dupA = defineModule({ name: 'dup-a', providers: [dupProviderA] })
const dupB = defineModule({ name: 'dup-b', providers: [dupProviderB] })
// @ts-expect-error duplicate provider key across modules
defineApp({ modules: [dupA, dupB] })

const childProvider = defineProvider({ key: 'child.service', useValue: 1 })
const childModule = defineModule({ name: 'child', providers: [childProvider] })
const parentModule = defineModule({ name: 'parent', imports: [childModule] })
// @ts-expect-error imported module with providers must also be listed in `modules`
defineApp({ modules: [parentModule] })

export { app, container, greeting, maybeGreeting, ready, wrong }
type _assertStoreValueOk = Assert<Equal<_storeValue, { get: () => number }>>
type _storeIsAsync = typeof storeProvider['__async'] extends true ? true : false
type _helloIsAsync = typeof helloProvider['__async'] extends true ? true : false
type _assertStoreKey = Assert<Equal<keyof RegistryOf<[typeof StoreModule, typeof HelloModule]>, 'app.config' | 'database.store' | 'hello.service'>>
type _assertValueAt = Assert<Equal<RegistryValueAt<RegistryOf<[typeof StoreModule]>, 'database.store'>, { get: () => number }>>
type _bareRegistry = RegistryOf<[typeof HelloModule]>
type _assertMissingDeps = Assert<MissingDeps<_bareRegistry, typeof helloProvider> extends never ? false : true>
