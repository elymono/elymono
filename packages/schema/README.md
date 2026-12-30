# @elymono/schema

TypeBox schema toolkit for Elymono. `@elymono/schema` provides `Type` (re-exported
from TypeBox) plus small helpers for describing request/response contracts. It
does **not** define an HTTP route DSL: routes are written with Elysia's native
`.get()` / `.post()` / `.group()` API, and `Elysia` validates requests with
the same TypeBox schemas.

## Quick start

```ts
import { Elysia } from 'elysia'
import { Type, defineContract } from '@elymono/schema'

const CreateUser = Type.Object({
  name: Type.String({ minLength: 1 }),
  email: Type.String({ format: 'email' }),
})
const User = Type.Object({ id: Type.String(), name: Type.String(), email: Type.String() })

export const createUserContract = defineContract({
  body: CreateUser,
  response: { 200: User },
})

const app = new Elysia().post('/users', async ({ body }) => {
  return { id: crypto.randomUUID(), name: body.name, email: body.email }
}, {
  body: createUserContract.body,
  response: createUserContract.response,
})
```

## Exports

- `Type` — TypeBox schema builders.
- `defineContract(contract)` — identity helper that keeps literal schema types.
- `ContractSchemas`, `ContractDefinition`, `ContractInputs`, `ContractResponse`,
  `ContractResponseType`, `ContractContext`, `StaticResponse` — type helpers.

No route DSL, no router, no `RouteDefinition`: those live in Elysia itself.
