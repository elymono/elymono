import { describe, test, expect } from 'bun:test'
import { defineApp, defineModule, defineProvider, AppState } from '../src/index.js'
import { createEventBus, InMemoryEventBus, EventDispatchError } from '../src/index.js'
import { Type } from 'typebox'

describe('InMemoryEventBus', () => {
  test('delivers to subscribers', async () => {
    const bus = new InMemoryEventBus()
    const received: unknown[] = []
    bus.on('e', (p) => { received.push(p) })
    await bus.emit('e', { n: 1 })
    expect(received).toEqual([{ n: 1 }])
  })

  test('validates payload against registered schema', async () => {
    const bus = new InMemoryEventBus()
    bus.registerSchema('e', Type.Object({ n: Type.Number() }))
    await expect(bus.emit('e', { n: 1 })).resolves.toBeUndefined()
    await expect(bus.emit('e', { n: 'x' })).rejects.toThrow(/schema validation/)
  })

  test('isolates subscriber failures', async () => {
    const bus = new InMemoryEventBus()
    const ok: number[] = []
    bus.on('e', () => { throw new Error('boom') })
    bus.on('e', (p: { n: number }) => { ok.push(p.n) })
    await expect(bus.emit('e', { n: 7 })).rejects.toBeInstanceOf(EventDispatchError)
    expect(ok).toEqual([7])
  })

  test('listenerCount and clear', async () => {
    const bus = new InMemoryEventBus()
    const off = bus.on('e', () => {})
    expect(bus.listenerCount('e')).toBe(1)
    off()
    expect(bus.listenerCount('e')).toBe(0)
    bus.on('e', () => {})
    bus.clear()
    expect(bus.listenerCount('e')).toBe(0)
  })
})

describe('Application event wiring', () => {
  test('publishes/subscribes wired via defineModule.events', async () => {
    const events: string[] = []
    const publisher = defineModule({
      name: 'pub',
      events: { publishes: { 'demo.created': Type.Object({ id: Type.String() }) } },
      routes: () => {
        const { Elysia } = require('elysia') as typeof import('elysia')
        return new Elysia().post('/emit', async ({ di }: any) => {
          await di.scope.get('event.bus').emit('demo.created', { id: '42' })
          return { ok: true }
        })
      },
    })
    const subscriber = defineModule({
      name: 'sub',
      imports: [publisher],
      events: {
        subscribes: [{ event: 'demo.created', handler: (p: unknown) => { events.push((p as { id: string }).id) } }],
      },
    })

    const app = defineApp({ modules: [publisher, subscriber], config: { server: { port: 0 } } })
    await app.listen(0)
    // trigger via elysia directly (app already ready)
    const res = await app.elysia.handle(new Request('http://localhost/emit', { method: 'POST' }))
    expect(res.status).toBe(200)
    await new Promise((r) => setTimeout(r, 20))
    expect(events).toEqual(['42'])
    await app.close()
  })
})

describe('Event factory binding', () => {
  test('resolves deps via container and binds handler', async () => {
    const events: string[] = []
    const publisher = defineModule({
      name: 'pub2',
      events: { publishes: { 'demo.bound': Type.Object({ id: Type.String() }) } },
      routes: () => {
        const { Elysia } = require('elysia') as typeof import('elysia')
        return new Elysia().post('/emit2', async ({ di }: any) => {
          await di.scope.get('event.bus').emit('demo.bound', { id: '7' })
          return { ok: true }
        })
      },
    })
    const subscriber = defineModule({
      name: 'sub2',
      imports: [publisher],
      providers: [defineProvider({ key: 'svc.greet', useValue: 'hi' })],
      events: {
        subscribes: [{
          event: 'demo.bound',
          factory: (deps) => (p: unknown) => { events.push(`${deps['svc.greet']}:${(p as { id: string }).id}`) },
          deps: ['svc.greet'],
        }],
      },
    })
    const app = defineApp({ modules: [publisher, subscriber], config: { server: { port: 0 } } })
    await app.listen(0)
    await app.elysia.handle(new Request('http://localhost/emit2', { method: 'POST' }))
    await new Promise((r) => setTimeout(r, 20))
    expect(events).toEqual(['hi:7'])
    await app.close()
  })
})
