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
 * `mode: 'strict'` and carries a `create()` factory.
 */
import { PACKAGE_NAME, STARTER_NAMESPACE } from '../shared'
import type { GreetRequest, GreetResult } from '../shared'

/** One Remote failure as it crosses the wire (a `RemoteError` instance on success paths). */
export interface RemoteFailureLike {
  readonly code?: string
  readonly message?: string
}

/** Wire envelope of one Remote call. */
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
  readonly starter?: GreeterFace
}

/** The mounted namespace face. */
export interface GreeterFace {
  greet(request: GreetRequest, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
}

/** Result of one panel-triggered call, flattened for rendering. */
export type GreetOutcome =
  | { readonly ok: true; readonly message: string; readonly at: string | null }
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

const GREET_REQUEST_CODEC = strictCodec<GreetRequest>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/greet:request`,
  (value) => {
    const raw = asRecord(value, 'greet.request')
    return { name: raw.name === undefined ? 'world' : asString(raw.name, 'greet.request.name') }
  },
  'who to greet; an absent name greets the world.',
)

const GREET_RESULT_CODEC = strictCodec<GreetResult>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/greet:result`,
  (value) => {
    const raw = asRecord(value, 'greet.result')
    return {
      message: asString(raw.message, 'greet.result.message'),
      at: raw.at === null ? null : asString(raw.at, 'greet.result.at'),
    }
  },
  'the greeting and the Host timestamp (null when the plugin Config disables it).',
)

/** The contribution mounted once per client context. */
export const STARTER_CONTRIBUTION: StarterContribution = {
  package: PACKAGE_NAME,
  descriptors: [
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/greet`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'greet',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: GREET_REQUEST_CODEC }],
      cancellation: { parameter: 'signal' },
      result: GREET_RESULT_CODEC,
      description: 'Greet somebody from the Host half and return the Host clock.',
    },
  ],
}

let face: GreeterFace | null = null

/**
 * Install or clear the mounted namespace face.
 * @param value - face when the namespace is ready, `null` when it went away.
 */
export function setGreeterFace(value: GreeterFace | null): void {
  face = value
}

/**
 * Call `starter.greet` and flatten the outcome for the panel.
 * @param name - user-supplied name; the Host validates it as well.
 * @returns a renderable success or failure value. Never throws.
 */
export async function callGreet(name: string): Promise<GreetOutcome> {
  const current = face
  if (current === null) return { ok: false, code: 'no-remote', error: 'the starter Remote is not mounted' }
  try {
    const result = await current.greet({ name })
    if (!result.ok) {
      return {
        ok: false,
        code: result.error?.code ?? 'remote-failed',
        error: result.error?.message ?? 'the Host refused the call',
      }
    }
    const value: unknown = result.value
    if (value === null || typeof value !== 'object') return { ok: false, code: 'bad-response', error: 'malformed response' }
    const payload = value as Record<string, unknown>
    if (typeof payload.message !== 'string') return { ok: false, code: 'bad-response', error: 'malformed response' }
    return { ok: true, message: payload.message, at: typeof payload.at === 'string' ? payload.at : null }
  } catch (error) {
    return { ok: false, code: 'local-error', error: String((error as Error)?.message ?? error) }
  }
}
