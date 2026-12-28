// src/app.ts — Application entry point
import { defineApp } from '@elysia-stack/core'
import { t } from 'elysia'
import { DatabaseModule } from './modules/database.js'
import { UserModule } from './modules/user.js'

// TypeBox schema for config validation
const AppConfigSchema = t.Object({
  server: t.Optional(t.Object({
    port: t.Optional(t.Number({ minimum: 0, maximum: 65535 })),
    host: t.Optional(t.String()),
  })),
  database: t.Optional(t.Object({
    url: t.Optional(t.String()),
    poolSize: t.Optional(t.Number({ minimum: 1 })),
  })),
  app: t.Optional(t.Object({
    name: t.Optional(t.String()),
    version: t.Optional(t.String()),
  })),
  debug: t.Optional(t.Boolean()),
})

async function main() {
  const app = defineApp({
    modules: [DatabaseModule, UserModule],
    configOptions: {
      configDir: './config',
      schema: AppConfigSchema,
    },
  })

  // Handle graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\n[App] Received SIGINT, shutting down...')
    await app.close()
    process.exit(0)
  })

  process.on('SIGTERM', async () => {
    console.log('[App] Received SIGTERM, shutting down...')
    await app.close()
    process.exit(0)
  })

  try {
    await app.listen()
    console.log(`[App] Environment: ${process.env.NODE_ENV ?? 'development'}`)
    console.log('[App] Try: http://localhost:3456/api/users')
  } catch (err) {
    console.error('[App] Failed to start:', err)
    process.exit(1)
  }
}

main()
