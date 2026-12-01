/**
 * The `starter` Typert Remote service.
 *
 * Two methods, chosen to be the two wire shapes a real plugin needs:
 *
 * - `describe` — unary: one snapshot of the Host process. It declares the reserved
 *   final `signal` parameter, so the gateway hands it a cancellation channel.
 * - `watch` — stream: an async generator of ticks, decorated with
 *   `@Remote({ mode: 'stream' })`. The gateway multiplexes it over the stream socket
 *   and stops it when the client aborts.
 *
 * Inheriting `TypertRemoteService` and marking a public method with `@Remote` is all
 * the wiring a third-party Host half needs: the gateway discovers the endpoint through
 * its source-mode reflection (this package has no generated Typert artifacts), and
 * takes care of peer identity, authorization, argument plumbing and cancellation. The
 * client mounts the matching descriptors from `src/client/remote.ts`.
 *
 * Method signatures stay `(…, signal)`: source-mode discovery parses parameter names
 * from `Function.prototype.toString`, so they must be simple identifiers — no
 * destructuring, no defaults, no rest parameters.
 *
 * @module @jiyr0119/dsh-plugin-starter/host/remote
 */
import type { Context } from '@deepseek-ai/cordis'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { DEFAULT_INTERVAL_MS, DEFAULT_TICKS, STARTER_NAMESPACE } from '../shared'
import type { Diagnostics, WatchRequest, WatchTick } from '../shared'
import type { StarterConfig } from '../index'
import { readField } from './config'
import { BadRequestError, parseWatchRequest } from './request'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The owner refused a payload that failed business validation. */
    'starter/bad-request': { readonly field?: string }
  }
}

/** Host half of the plugin: one namespace, two methods. */
export class StarterService extends TypertRemoteService {
  private readonly config: StarterConfig

  /**
   * @param ctx - owning Cordis context; the service is rejected when it is disposed.
   * @param config - resolved plugin settings, read on every call so live edits apply.
   */
  constructor(ctx: Context, config: StarterConfig = {}) {
    super(ctx, STARTER_NAMESPACE)
    this.config = config
  }

  /**
   * Read one snapshot of the Host process.
   * @param signal - cancellation channel owned by the gateway.
   * @returns the snapshot; `workspace` is null when Config hides it.
   */
  @Remote
  async describe(signal: AbortSignal): Promise<Diagnostics> {
    signal.throwIfAborted()
    const hideWorkspace = readField(this.config.showWorkspacePath, true) === false
    return {
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      pid: process.pid,
      uptimeSeconds: Math.floor(process.uptime()),
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      workspace: hideWorkspace ? null : process.cwd(),
      at: new Date().toISOString(),
    }
  }

  /**
   * Emit ticks at the configured pace until the count is reached or the caller aborts.
   * @param request - `{ ticks? }`; clamps to the accepted range.
   * @param signal - cancellation channel owned by the gateway; aborting stops the loop.
   * @returns one item per tick.
   */
  @Remote({ mode: 'stream' })
  async *watch(request: WatchRequest, signal: AbortSignal): AsyncIterable<WatchTick> {
    signal.throwIfAborted()
    let ticks: number
    try {
      ticks = parseWatchRequest(request, readField(this.config.ticks, DEFAULT_TICKS)).ticks ?? DEFAULT_TICKS
    } catch (error) {
      if (error instanceof BadRequestError) {
        throw new RemoteError('starter/bad-request', error.message, { field: error.field })
      }
      throw error
    }
    const interval = readField(this.config.tickIntervalMs, DEFAULT_INTERVAL_MS)
    const pace = Number.isFinite(interval) ? Math.max(0, interval) : DEFAULT_INTERVAL_MS
    for (let index = 1; index <= ticks; index += 1) {
      await sleep(pace, signal)
      yield { index, at: new Date().toISOString() }
    }
  }
}

/**
 * Sleep that ends early — with an abort error — when the caller cancels.
 * @param ms - delay in milliseconds.
 * @param signal - cancellation channel.
 * @returns nothing.
 */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new Error('aborted'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort(): void {
      clearTimeout(timer)
      reject(signal.reason ?? new Error('aborted'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}
