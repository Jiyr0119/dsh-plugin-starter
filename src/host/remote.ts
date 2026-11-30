/**
 * The `starter` Typert Remote service.
 *
 * Inheriting `TypertRemoteService` and marking a public method with `@Remote` is all
 * the wiring a third-party Host half needs: the gateway discovers the endpoint through
 * its source-mode reflection (this package has no generated Typert artifacts), and
 * takes care of peer identity, authorization, argument plumbing and cancellation. The
 * client mounts the matching descriptor from `src/client/remote.ts`.
 *
 * Method signatures stay `(request, signal)`: source-mode discovery parses parameter
 * names from `Function.prototype.toString`, so they must be simple identifiers — no
 * destructuring, no defaults, no rest parameters.
 *
 * @module @jiyr0119/dsh-plugin-starter/host/remote
 */
import type { Context } from '@deepseek-ai/cordis'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { STARTER_NAMESPACE } from '../shared'
import type { GreetRequest, GreetResult } from '../shared'
import type { StarterConfig } from '../index'
import { readField } from './config'
import { BadRequestError, parseGreetRequest } from './request'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The owner refused a payload that failed business validation. */
    'starter/bad-request': { readonly field?: string }
  }
}

/** Host half of the plugin: one namespace, one method. */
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
   * Greet somebody and report the Host clock.
   * @param request - `{ name }`; an empty payload greets `world`.
   * @param signal - cancellation channel owned by the gateway.
   * @returns the greeting and an ISO-8601 timestamp, or `null` when disabled by Config.
   */
  @Remote
  async greet(request: GreetRequest, signal: AbortSignal): Promise<GreetResult> {
    signal.throwIfAborted()
    let name: string
    try {
      name = parseGreetRequest(request).name
    } catch (error) {
      if (error instanceof BadRequestError) {
        throw new RemoteError('starter/bad-request', error.message, { field: error.field })
      }
      throw error
    }
    const greeting = readField(this.config.greeting, 'Hello').trim()
    return {
      message: `${greeting === '' ? 'Hello' : greeting}, ${name}`,
      at: readField(this.config.includeTimestamp, true) === false ? null : new Date().toISOString(),
    }
  }
}
