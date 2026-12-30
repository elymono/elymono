// ============================================================
// @elymono/worker — background task execution
// ============================================================
//
// Worker is a Core-adjacent capability: it runs background tasks and
// (stage 2) consumes events asynchronously. It is NOT part of the request
// path; modules enqueue work, the worker drains it.

export type TaskHandler<T = unknown> = (payload: T) => void | Promise<void>

export interface Task<T = unknown> {
  readonly id: string
  readonly name: string
  readonly payload: T
  readonly attempts: number
}

export interface WorkerOptions {
  /** Max concurrent tasks. Default 4. */
  readonly concurrency?: number
  /** Max retry attempts per task. Default 0. */
  readonly maxRetries?: number
  /** Base backoff ms for retries. Default 50. */
  readonly backoffMs?: number
}

export interface Worker {
  /** Register a named task handler. */
  register<T = unknown>(name: string, handler: TaskHandler<T>): void
  /** Enqueue a task for execution. */
  enqueue<T = unknown>(name: string, payload: T): string
  /** Stop accepting new tasks and wait for in-flight ones. */
  shutdown(): Promise<void>
  /** Number of tasks currently in-flight. */
  inFlight(): number
  /** Number of tasks queued but not yet started. */
  queued(): number
}

let counter = 0
function nextId(): string { return `task_${++counter}` }

export function createWorker(options: WorkerOptions = {}): Worker {
  const concurrency = options.concurrency ?? 4
  const maxRetries = options.maxRetries ?? 0
  const backoffMs = options.backoffMs ?? 50

  const handlers = new Map<string, TaskHandler<unknown>>()
  const queue: Task[] = []
  const inFlightSet = new Set<string>()
  let draining = false
  let shutdownRequested = false
  const waiters: Array<() => void> = []

  async function run(task: Task): Promise<void> {
    const handler = handlers.get(task.name)
    if (!handler) {
      console.error(`[worker] no handler registered for '${task.name}'`)
      return
    }
    inFlightSet.add(task.id)
    try {
      await handler(task.payload)
    } catch (err) {
      if (task.attempts < maxRetries) {
        queue.push({ ...task, attempts: task.attempts + 1 })
        setTimeout(() => pump(), backoffMs * (task.attempts + 1))
      } else {
        console.error(`[worker] task '${task.name}' (${task.id}) failed:`, err)
      }
    } finally {
      inFlightSet.delete(task.id)
      pump()
    }
  }

  function pump(): void {
    while (inFlightSet.size < concurrency && queue.length > 0) {
      const task = queue.shift()!
      void run(task)
    }
    if (shutdownRequested && inFlightSet.size === 0 && queue.length === 0) {
      while (waiters.length) waiters.shift()!()
    }
  }

  return {
    register(name, handler) { handlers.set(name, handler as unknown as TaskHandler<unknown>) },
    enqueue(name, payload) {
      if (shutdownRequested) throw new Error('worker is shutting down')
      const task: Task = { id: nextId(), name, payload, attempts: 0 }
      queue.push(task)
      pump()
      return task.id
    },
    async shutdown() {
      shutdownRequested = true
      if (inFlightSet.size === 0 && queue.length === 0) return
      await new Promise<void>((resolve) => { waiters.push(resolve) })
    },
    inFlight() { return inFlightSet.size },
    queued() { return queue.length },
  }
}
