// ============================================================
// @elymono/schema Tests — contract + TypeBox inference
// ============================================================

import { describe, test, expect } from 'bun:test'
import { Type } from '../src/index.js'
import { defineContract } from '../src/index.js'

describe('defineContract', () => {
  test('returns config unchanged', () => {
    const c = defineContract({
      body: Type.Object({ name: Type.String() }),
      response: { 200: Type.Object({ id: Type.String() }) },
    })
    expect(c.body).toBeTruthy()
    expect(c.response).toBeTruthy()
  })

  test('Type.Object produces a usable schema', () => {
    const s = Type.Object({ n: Type.Number() })
    expect(s.type).toBe('object')
  })
})
