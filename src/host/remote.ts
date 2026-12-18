/**
 * The `starter` Typert Remote service.
 *
 * The wire shapes a real plugin needs:
 *
 * - `describe` — unary: one snapshot of the Host process. It declares the reserved
 *   final `signal` parameter, so the gateway hands it a cancellation channel.
 * - `watch` — stream: an async generator of ticks, decorated with
 *   `@Remote({ mode: 'stream' })`. The gateway multiplexes it over the stream socket
 *   and stops it when the client aborts.
 *
 * `listInstalled`, `inspect` and `scaffold` are plain unary methods on the same
 * service: they read the installed package and drive the generator this package ships.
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
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { DEFAULT_INTERVAL_MS, DEFAULT_TICKS, STARTER_NAMESPACE } from '../shared'
import type { ContractFinding, ContractReport, Diagnostics, InspectRequest, InstalledList, ScaffoldRequest, ScaffoldResult, WatchRequest, WatchTick } from '../shared'
import { findModulesRoot, findPackageRoot, inspectInstalled, scanInstalled } from './inspect'
import { runScaffold } from './scaffold'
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
   * Whether diagnostics may carry Host filesystem paths. `showWorkspacePath` is off by
   * default, so a reply only contains the working directory, the profile `node_modules`
   * root or the inspected package root after the user explicitly opts in.
   * @returns true only when the live setting is exactly `true`.
   */
  private showPaths(): boolean {
    return readField(this.config.showWorkspacePath, false) === true
  }

  /**
   * Read one snapshot of the Host process.
   * @param signal - cancellation channel owned by the gateway.
   * @returns the snapshot; `workspace` is null unless `showWorkspacePath` is enabled.
   */
  @Remote
  async describe(signal: AbortSignal): Promise<Diagnostics> {
    signal.throwIfAborted()
    return {
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      pid: process.pid,
      uptimeSeconds: Math.floor(process.uptime()),
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      workspace: this.showPaths() ? process.cwd() : null,
      at: new Date().toISOString(),
    }
  }

  /**
   * Check the installed package against the silent-failure rules in `docs/checklist.md`.
   *
   * This is the method the demo is really about: it reads the copy the profile mounted,
   * so it reports what the running plugin actually ships, not what the repository says.
   * @param signal - cancellation channel owned by the gateway.
   * @returns one report; a package root that cannot be found is itself a finding.
   */
  @Remote
  async listInstalled(signal: AbortSignal): Promise<InstalledList> {
    signal.throwIfAborted()
    const root = findPackageRoot(dirname(fileURLToPath(import.meta.url)))
    const modules = root === null ? null : findModulesRoot(root)
    const canScaffold = root !== null && existsSync(join(root, 'scripts', 'scaffold.mjs'))
    if (modules === null) return { root: '', plugins: [], canScaffold }
    const list = scanInstalled(modules)
    return { ...list, root: this.showPaths() ? list.root : '', canScaffold }
  }

  @Remote
  async inspect(request: InspectRequest, signal: AbortSignal): Promise<ContractReport> {
    signal.throwIfAborted()
    const target = typeof request?.package === 'string' ? request.package : undefined
    const root = findPackageRoot(dirname(fileURLToPath(import.meta.url)))
    if (root === null) {
      const orphan: ContractFinding = {
        id: 'identity.manifest',
        level: 'fail',
        detail: 'package root not found from the running Host module',
        fix: 'install the built package, not a loose module',
      }
      return { checkedAt: new Date().toISOString(), package: '', root: '', findings: [orphan] }
    }
    const report = inspectInstalled(root, target)
    // The report is copied into issues; its absolute root is a Host path like the
    // workspace, so it travels only when the user enabled `showWorkspacePath`.
    return this.showPaths() ? report : { ...report, root: '' }
  }

  /**
   * Generate a new plugin from this template with the bundled generator.
   *
   * The browser half never touches the filesystem: it sends the target directory and
   * the name, and this method expands `~`, validates the name and runs the generator —
   * `{ ok: false }` describes both a refused request and a failed run.
   * @param request - `{ name, directory, title?, hostOnly? }` from the panel.
   * @param signal - cancellation channel owned by the gateway.
   * @returns the generator outcome; a package root that cannot be found is itself a
   *   failed result rather than a rejection.
   */
  @Remote
  async scaffold(request: ScaffoldRequest, signal: AbortSignal): Promise<ScaffoldResult> {
    signal.throwIfAborted()
    const root = findPackageRoot(dirname(fileURLToPath(import.meta.url)))
    if (root === null) {
      const directory = typeof request?.directory === 'string' ? request.directory : ''
      return { ok: false, directory, output: 'package root not found from the running Host module' }
    }
    return runScaffold(root, request)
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
