// ============================================================
// @elymono/schema — compile-time assertions
// ============================================================

import { Type } from '../src/index.js'
import { defineContract } from '../src/index.js'
import type { ContractInputs, ContractResponseType } from '../src/index.js'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T

const Body = Type.Object({ name: Type.String(), age: Type.Number() })
const Query = Type.Object({ page: Type.Optional(Type.Number()) })
const contract = defineContract({ body: Body, query: Query, response: { 200: Body } })

type _Body = Assert<Equal<ContractInputs<typeof contract>['body'], { name: string; age: number }>>
type _Query = Assert<Equal<ContractInputs<typeof contract>['query'], { page?: number }>>
type _Response = Assert<Equal<ContractResponseType<typeof contract>, { name: string; age: number }>>

void contract
void Body
void Query
