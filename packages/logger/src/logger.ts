// ============================================================
// @elymono/logger — Logger Module powered by @visulima/pail
// ============================================================

import { AsyncLocalStorage } from 'node:async_hooks'
import { createPail, type Pail } from '@visulima/pail'
import { createWideEvent, type WideEvent } from '@visulima/pail/wide-event'
import { defineModule, defineProvider } from '@elymono/core'
import type { AppModule } from '@elymono/core'

// ─── Types ──────────────────────────────────────────────────

/**
 * Logger instance type re-exported from Pail.
 */
export type Logger = Pail

/**
 * Configuration for the Logger module.
 */
export interface LoggerConfig {
  /** Log level. Defaults to 'info' in production, 'debug' otherwise */
  level?: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'silent'

  /** Scope prefix for all logs. Defaults to ['app'] */
  scope?: string[]

  /** Routes to exclude from request logging (glob patterns) */
  excludeRoutes?: string[]

  /** Routes to include in request logging (glob patterns) */
  includeRoutes?: string[]
}

// ─── Provider Keys ──────────────────────────────────────────

export const LOGGER_KEY = 'logger.instance'

// ─── Internal Helper ────────────────────────────────────────

/**
 * pail's level names are RFC 5424 style: info → informational, warn → warning.
 * Passing 'info' / 'warn' straight through makes pail fall back to 'debug'.
 */
const LEVEL_MAP: Record<Exclude<NonNullable<LoggerConfig['level']>, 'silent'>, string> = {
  trace: 'trace',
  debug: 'debug',
  info: 'informational',
  warn: 'warning',
  error: 'error',
}

/** pail has no 'silent' level; map it to a disabled logger. */
function resolveLevel(config: LoggerConfig): string {
  const level = config.level ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug')
  if (level === 'silent') return 'debug'
  return LEVEL_MAP[level] ?? level
}

function createLoggerInstance(config: LoggerConfig): Pail {
  return createPail({
    logLevel: resolveLevel(config),
    disabled: config.level === 'silent',
    scope: config.scope ?? ['app'],
    stderr: process.stderr,
    stdout: process.stdout,
  })
}

// ─── Request Middleware ─────────────────────────────────────

/** Headers never copied into the request log (they carry credentials). */
const SENSITIVE_HEADERS = new Set(['authorization', 'cookie', 'proxy-authorization', 'set-cookie', 'x-api-key', 'x-auth-token'])

/** Convert pail's glob pattern (`*`, `**`, `?`) into a RegExp. */
function globToRegex(pattern: string): RegExp {
  let source = '^'
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i]!
    if (char === '*' && pattern[i + 1] === '*') {
      i++
      if (pattern[i + 1] === '/') i++
      source += '.*'
    } else if (char === '*') {
      source += '[^/]*'
    } else if (char === '?') {
      source += '[^/]'
    } else {
      source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
  }
  return new RegExp(`${source}$`)
}

const globCache = new Map<string, RegExp>()

function matchesPattern(path: string, pattern: string): boolean {
  let regex = globCache.get(pattern)
  if (!regex) {
    regex = globToRegex(pattern)
    globCache.set(pattern, regex)
  }
  return regex.test(path)
}

function shouldLog(path: string, include?: string[], exclude?: string[]): boolean {
  if (exclude?.some((pattern) => matchesPattern(path, pattern))) return false
  if (!include?.length) return true
  return include.some((pattern) => matchesPattern(path, pattern))
}

function extractSafeHeaders(headers: Headers): Record<string, string> {
  const safe: Record<string, string> = {}
  headers.forEach((value, key) => {
    if (!SENSITIVE_HEADERS.has(key.toLowerCase())) safe[key.toLowerCase()] = value
  })
  return safe
}

const requestStorage = new AsyncLocalStorage<WideEvent>()

/**
 * Request-scoped wide-event logging, written against Elysia 2's hook API
 * (`derive('global', fn)` instead of the 1.x `derive({ as: 'global' }, fn)`).
 *
 * @visulima/pail/middleware/elysia still uses the 1.x `{ as }` option, which
 * Elysia 2.0 flags as deprecated, so the middleware lives here instead.
 */
function createRequestLoggerPlugin(rootLogger: Pail, config: LoggerConfig) {
  // Elysia is an optional peer: resolve at runtime, not at import time.
  const { Elysia } = require('elysia') as typeof import('elysia')
  const app = new Elysia()
  const state = new WeakMap<Request, { event: WideEvent; finish: (options?: { status?: number; error?: Error }) => void }>()

  function startEvent(request: Request): WideEvent | undefined {
    const url = new URL(request.url)
    const path = url.pathname
    const method = request.method

    if (!shouldLog(path, config.includeRoutes, config.excludeRoutes)) return undefined

    const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
    const event = createWideEvent({
      name: `${method} ${path}`,
      pail: rootLogger as never,
      autoEmit: false,
    })
    event.set({
      method,
      path,
      requestId,
      headers: extractSafeHeaders(request.headers),
    })

    let emitted = false
    const finish = (options: { status?: number; error?: Error } = {}) => {
      if (emitted) return
      emitted = true
      if (options.error) event.error('unhandled error', options.error)
      event.finish({ status: options.status ?? 200 })
    }

    state.set(request, { event, finish })
    requestStorage.enterWith(event)
    return event
  }

  // onRequest is the only hook that runs for every request — including
  // 404s from unmatched routes, which never reach derive/handlers.
  app.onRequest(({ request }: { request: Request }) => {
    startEvent(request)
  })

  // derive exposes the event on the handler context as `log` (same shape
  // pail's middleware offered: `({ log }) => log.set(...)`).
  app.derive('global', ({ request }: { request: Request }) => {
    let event = state.get(request)?.event
    if (!event) event = startEvent(request)
    return { log: event }
  })

  // onAfterResponse sees every path (including 404/500). set.status carries
  // the handler's status (undefined means 200); mounted handlers that return
  // a Response bypass set.status, so fall back to the response's status.
  app.onAfterResponse('global', ({ request, set, responseValue }: any) => {
    const status = typeof set.status === 'number'
      ? set.status
      : responseValue instanceof Response ? responseValue.status : 200
    state.get(request)?.finish({ status })
  })

  return app
}

// ─── Module Factory ─────────────────────────────────────────

/**
 * Creates a LoggerModule that provides:
 * - Application-level logger (singleton provider via LOGGER_KEY)
 * - Request-scoped logging via Elysia middleware (pailPlugin)
 * - useLogger() for accessing logger from anywhere in async call stack
 *
 * @param config - Logger configuration
 * @returns An AppModule ready to be registered with defineApp
 *
 * @example
 * ```typescript
 * import { createLoggerModule } from '@elymono/logger'
 *
 * const LoggerModule = createLoggerModule({
 *   level: 'debug',
 *   scope: ['my-app'],
 * })
 * ```
 */
export function createLoggerModule(config: LoggerConfig = {}): AppModule {
  const rootLogger = createLoggerInstance(config)

  return defineModule({
    name: 'logger',

    providers: [
      defineProvider({
        key: LOGGER_KEY,
        useValue: rootLogger,
      }),
    ],

    routes: () => createRequestLoggerPlugin(rootLogger, config),

    onInit: () => {
      rootLogger.info(`Logger initialized (level=${resolveLevel(config)})`)
    },

    onClose: () => {
      rootLogger.info('Logger shutting down')
    },
  })
}

// ─── Re-exports ─────────────────────────────────────────────

/**
 * Access the current request-scoped logger from anywhere in the async call stack.
 * Only works within a request context (after LoggerModule is installed).
 */
export const useLogger = (): WideEvent => {
  const store = requestStorage.getStore()
  if (!store) {
    throw new Error('[elymono/logger] useLogger() called outside of a request context (LoggerModule not installed?)')
  }
  return store
}

