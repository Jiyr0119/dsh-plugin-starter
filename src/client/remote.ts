/**
 * Client-side access to the `starter` Remote namespace.
 *
 * Third-party namespaces are not statically known to the client bundle, so the plugin
 * mounts its own Host-for-Client contribution: `ctx.remote.$mount(contribution)`. Once
 * mounted, the namespace appears as `ctx.remote.starter`. The package can then be
 * injected by the fully-qualified service name `remote.starter`, which is how the
 * panel waits for the namespace instead of racing the mount.
 *
 * The descriptors are handwritten because the official Typert generator only supports
 * the DSH monorepo layout. `$mount` requires the generated shape: every input codec is
 * `mode: 'strict'` and carries a `create()` factory. `mode: 'stream'` on a descriptor
 * is what makes the gateway hand the call to `invokeStream` and return an
 * async-iterable instead of one value.
 */
import { PACKAGE_NAME, STARTER_NAMESPACE } from '../shared'
import type { Diagnostics, WatchRequest, WatchTick } from '../shared'

/** One Remote failure as it crosses the wire (a `RemoteError` instance on success paths). */
export interface RemoteFailureLike {
  readonly code?: string
  readonly message?: string
}

/** Wire envelope of one unary Remote call. */
export type RemoteResultLike<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error?: RemoteFailureLike }

/** A strict codec: shape must match generated output. */
export interface StrictCodec<Value = unknown> {
  readonly mode: 'strict'
  readonly typeSymbol: string
  readonly create: () => { parse(value: unknown): Value }
  readonly description?: string
}

/** One invocation parameter. */
export interface StarterParameter {
  readonly name: string
  readonly wire: string
  readonly source: 'json'
  readonly codec: StrictCodec
  readonly description?: string
}

/** One direct Remote method descriptor. */
export interface StarterDescriptor {
  readonly id: string
  readonly service: string
  readonly namespace: string
  readonly method: string
  /** Absent for a unary method; `stream` opens the gateway's stream socket instead. */
  readonly mode?: 'stream'
  readonly invocation: { readonly kind: 'direct' }
  readonly parameters: readonly StarterParameter[]
  readonly cancellation?: { readonly parameter: 'signal' }
  readonly result: StrictCodec
  readonly description?: string
}

/** Host-for-Client contribution consumed by `ctx.remote.$mount()`. */
export interface StarterContribution {
  readonly package: string
  readonly descriptors: readonly StarterDescriptor[]
}

/** Structural subset of `ctx.remote` used by this plugin. */
export interface RemoteLike {
  $mount(contribution: StarterContribution): Promise<() => Promise<void>>
  readonly starter?: StarterFace
}

/** The mounted namespace face: one unary method and one stream. */
export interface StarterFace {
  describe(signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
  watch(request: WatchRequest, signal?: AbortSignal): AsyncIterable<unknown>
}

/** A failure this plugin can name, so the panel can localize it by `code`. */
export class StarterCallError extends Error {
  /** Stable failure code: `no-remote`, `bad-response`, or a Host `RemoteError` code. */
  readonly code: string

  /**
   * @param code - stable failure code.
   * @param message - developer-facing diagnostic.
   */
  constructor(code: string, message: string) {
    super(message)
    this.name = 'StarterCallError'
    this.code = code
  }
}

/** Result of one snapshot call, flattened for rendering. */
export type DescribeOutcome =
  | { readonly ok: true; readonly diagnostics: Diagnostics }
  | { readonly ok: false; readonly code: string; readonly error: string }

/**
 * Build a strict codec whose `parse` is the documented client-side check.
 * @param typeSymbol - wire type name, conventionally `<package>#<namespace>/<method>:<part>`.
 * @param parse - explicit validator/normalizer.
 * @param description - optional wire description.
 */
function strictCodec<Value>(typeSymbol: string, parse: (value: unknown) => Value, description?: string): StrictCodec<Value> {
  return { mode: 'strict', typeSymbol, create: () => ({ parse }), ...description === undefined ? {} : { description } }
}

/** Assert an object payload. */
function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${field} must be an object`)
  return value as Record<string, unknown>
}

/** Assert a string payload. */
function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new TypeError(`${field} must be a string`)
  return value
}

/** Assert a finite number payload. */
function asNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`)
  return value
}

const WATCH_REQUEST_CODEC = strictCodec<WatchRequest>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/watch:request`,
  (value) => {
    if (value === undefined || value === null) return {}
    const raw = asRecord(value, 'watch.request')
    return raw.ticks === undefined ? {} : { ticks: asNumber(raw.ticks, 'watch.request.ticks') }
  },
  'how many ticks to emit; omitted uses the plugin setting.',
)

const DIAGNOSTICS_CODEC = strictCodec<Diagnostics>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/describe:result`,
  (value) => {
    const raw = asRecord(value, 'describe.result')
    return {
      node: asString(raw.node, 'describe.result.node'),
      platform: asString(raw.platform, 'describe.result.platform'),
      arch: asString(raw.arch, 'describe.result.arch'),
      pid: asNumber(raw.pid, 'describe.result.pid'),
      uptimeSeconds: asNumber(raw.uptimeSeconds, 'describe.result.uptimeSeconds'),
      startedAt: asString(raw.startedAt, 'describe.result.startedAt'),
      workspace: raw.workspace === null ? null : asString(raw.workspace, 'describe.result.workspace'),
      at: asString(raw.at, 'describe.result.at'),
    }
  },
  'one snapshot of the Host process.',
)

const WATCH_TICK_CODEC = strictCodec<WatchTick>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/watch:item`,
  (value) => {
    const raw = asRecord(value, 'watch.item')
    return { index: asNumber(raw.index, 'watch.item.index'), at: asString(raw.at, 'watch.item.at') }
  },
  'one tick of the probe stream.',
)

/** The contribution mounted once per client context. */
export const STARTER_CONTRIBUTION: StarterContribution = {
  package: PACKAGE_NAME,
  descriptors: [
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/describe`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'describe',
      invocation: { kind: 'direct' },
      parameters: [],
      cancellation: { parameter: 'signal' },
      result: DIAGNOSTICS_CODEC,
      description: 'Snapshot the Host process: runtime, platform, pid, uptime and workspace.',
    },
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/watch`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'watch',
      mode: 'stream',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: WATCH_REQUEST_CODEC }],
      cancellation: { parameter: 'signal' },
      result: WATCH_TICK_CODEC,
      description: 'Stream ticks from the Host at the configured pace until cancelled.',
    },
  ],
}

/**
 * Call `starter.describe` and flatten the outcome for the panel.
 * @param face - the mounted namespace, or null while it is absent.
 * @returns a renderable success or failure value. Never throws.
 */
export async function callDescribe(face: StarterFace | null): Promise<DescribeOutcome> {
  if (face === null) return { ok: false, code: 'no-remote', error: 'the starter Remote is not mounted' }
  try {
    const result = await face.describe()
    if (!result.ok) {
      return {
        ok: false,
        code: result.error?.code ?? 'remote-failed',
        error: result.error?.message ?? 'the Host refused the call',
      }
    }
    return { ok: true, diagnostics: DIAGNOSTICS_CODEC.create().parse(result.value) }
  } catch (error) {
    return { ok: false, code: 'bad-response', error: String((error as Error)?.message ?? error) }
  }
}

/**
 * Open the `starter.watch` stream and validate every item.
 * @param face - the mounted namespace, or null while it is absent.
 * @param request - tick count override; the Host clamps it.
 * @param signal - caller-owned cancellation, forwarded as the reserved final argument.
 * @returns the decoded ticks.
 * @throws StarterCallError when the namespace is missing or an item is malformed.
 */
export async function* callWatch(
  face: StarterFace | null,
  request: WatchRequest,
  signal: AbortSignal,
): AsyncIterable<WatchTick> {
  if (face === null) throw new StarterCallError('no-remote', 'the starter Remote is not mounted')
  const tick = WATCH_TICK_CODEC.create()
  for await (const item of face.watch(request, signal)) {
    yield tick.parse(item)
  }
}
