import { describe, test, expect } from 'bun:test'
import { createWorker } from '../src/index.js'

describe('worker', () => {
  test('runs enqueued tasks', async () => {
    const w = createWorker({ concurrency: 2 })
    const out: number[] = []
    w.register('double', async (p: { n: number }) => { out.push(p.n * 2) })
    w.enqueue('double', { n: 3 })
    w.enqueue('double', { n: 4 })
    await w.shutdown()
    expect(out.sort()).toEqual([6, 8])
  })

  test('retries on failure up to maxRetries', async () => {
    const w = createWorker({ concurrency: 1, maxRetries: 2, backoffMs: 1 })
    let attempts = 0
    w.register('flaky', async () => { attempts++; if (attempts < 3) throw new Error('nope') })
    w.enqueue('flaky', null)
    await w.shutdown()
    expect(attempts).toBe(3)
  })

  test('shutdown rejects new enqueues', async () => {
    const w = createWorker()
    await w.shutdown()
    expect(() => w.enqueue('x', null)).toThrow(/shutting down/)
  })
})
