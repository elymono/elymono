// ============================================================
// @elymono/schema — TypeBox contract helpers (no database types)
// ============================================================
//
// `@elymono/schema` is a schema toolkit built on TypeBox. It provides
// `Type` and the `Static`-based inference helpers, plus a convenience
// `defineContract` wrapper. It does NOT define routes, HTTP methods or a
// router: those live in Elysia itself (see the Elysia Adapter in core).
//
// A "contract" here is just a plain object of TypeBox schemas describing
// request/response bodies. There is no second route DSL on top of Elysia.

import type { AnySchema } from 'elysia'
import type { Static } from 'typebox'

/** Parts of a request a contract can describe. Each value is a TypeBox schema. */
export interface ContractSchemas {
  body?: AnySchema
  query?: AnySchema
  params?: AnySchema
  headers?: AnySchema
}

/** Response schema: one schema, or a map keyed by HTTP status code. */
export type ContractResponse = AnySchema | Record<number, AnySchema>

/** A complete contract: request parts plus an optional response schema. */
export interface ContractDefinition extends ContractSchemas {
  response?: ContractResponse
}

/**
 * Define a request/response contract. The object is returned as-is (purely
 * descriptive); Elysia routes consume the schemas directly.
 *
 * @example
 * const createUser = defineContract({
 *   body: Type.Object({ name: Type.String(), email: Type.String({ format: 'email' }) }),
 *   response: { 200: Type.Object({ id: Type.String() }) },
 * })
 */
export function defineContract<const C extends ContractDefinition>(contract: C): C {
  return contract
}

/** Static type of every declared request part of a contract. */
export type ContractInputs<C extends ContractSchemas> = {
  readonly body: C extends { readonly body: infer B extends AnySchema } ? Static<B> : undefined
  readonly query: C extends { readonly query: infer Q extends AnySchema } ? Static<Q> : undefined
  readonly params: C extends { readonly params: infer P extends AnySchema } ? Static<P> : undefined
  readonly headers: C extends { readonly headers: infer H extends AnySchema } ? Static<H> : undefined
}

/** Static type of a response schema (or one status entry of a status map). */
export type StaticResponse<S> = S extends AnySchema ? Static<S> : never

/** Static type of the declared response schema: union over status entries when it's a status map. */
export type ContractResponseType<C extends { readonly response?: ContractResponse }> =
  C extends { readonly response: infer R }
    ? R extends Record<number, AnySchema>
      ? { [K in keyof R]: StaticResponse<R[K]> }[keyof R]
      : StaticResponse<R>
    : unknown

/** The shape a handler receives from its contract (request parts only). */
export type ContractContext<C extends ContractSchemas> = ContractInputs<C>
