// src/modules/database.ts — Database module with async provider
import { defineModule, defineProvider } from '@elysia-stack/core'

/** Simulated database connection */
interface DbConnection {
  connected: boolean
  url: string
  query(sql: string): Promise<{ rows: unknown[] }>
}

export const DB_CONNECTION_KEY = 'db.connection'

export const DatabaseModule = defineModule({
  name: 'database',

  providers: [
    defineProvider({
      key: DB_CONNECTION_KEY,
      useAsyncFactory: async (...args) => {
        const config = args[0] as { database: { url: string; poolSize: number } }
        console.log(`[Database] Connecting to ${config.database.url}...`)
        // Simulate async connection
        await new Promise(resolve => setTimeout(resolve, 10))

        const connection: DbConnection & AsyncDisposable = {
          connected: true,
          url: config.database.url,
          async query(sql: string) {
            console.log(`[Database] Query: ${sql}`)
            return { rows: [] }
          },
          async [Symbol.asyncDispose]() {
            console.log('[Database] Connection closed')
          },
        }

        console.log('[Database] Connected successfully')
        return connection
      },
      deps: ['app.config'],
      scope: 'singleton',
    }),
  ],

  onInit: () => {
    console.log('[Database] Module initialized')
  },

  onClose: () => {
    console.log('[Database] Module closing')
  },
})
