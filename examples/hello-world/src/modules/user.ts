// src/modules/user.ts — User module with routes and DI
import { Elysia } from 'elysia'
import { defineModule, defineProvider } from '@elysia-stack/core'
import { DB_CONNECTION_KEY } from './database.js'

interface UserService {
  getUsers(): Promise<{ id: number; name: string }[]>
  getUserById(id: number): Promise<{ id: number; name: string } | null>
}

export const USER_SERVICE_KEY = 'user.service'

export const UserModule = defineModule({
  name: 'user',
  imports: [], // DatabaseModule is imported at app level

  providers: [
    defineProvider({
      key: USER_SERVICE_KEY,
      useAsyncFactory: async (...args) => {
        const db = args[0] as { query(sql: string): Promise<{ rows: unknown[] }> }
        const service: UserService = {
          async getUsers() {
            // In real app: await db.query('SELECT * FROM users')
            return [
              { id: 1, name: 'Alice' },
              { id: 2, name: 'Bob' },
            ]
          },
          async getUserById(id: number) {
            const users = await service.getUsers()
            return users.find(u => u.id === id) ?? null
          },
        }
        return service
      },
      deps: [DB_CONNECTION_KEY],
      scope: 'singleton',
    }),
  ],

  routes: () => {
    return new Elysia({ prefix: '/api/users' })
      .get('/', async (ctx: unknown) => {
        const { di } = ctx as { di: { scope: { getAsync(key: string): Promise<unknown> } } }
        const userService = await di.scope.getAsync(USER_SERVICE_KEY) as UserService
        const users = await userService.getUsers()
        return { users }
      })
      .get('/:id', async (ctx: unknown) => {
        const { di, params } = ctx as {
          di: { scope: { getAsync(key: string): Promise<unknown> } }
          params: { id: string }
        }
        const userService = await di.scope.getAsync(USER_SERVICE_KEY) as UserService
        const user = await userService.getUserById(Number(params.id))
        if (!user) {
          return { error: 'User not found' }
        }
        return { user }
      })
  },

  onInit: () => {
    console.log('[User] Module initialized')
  },
})
