/**
 * The Host half's one Remote method: `greet` on the `{{NAMESPACE}}` namespace.
 *
 * The greeting prefix is a profile setting (`Config.greeting`), read once when the
 * service mounts. The method itself stays small on purpose: validate what arrived from
 * the wire, answer with `{ message, at }`, and throw a `RemoteError` carrying a stable
 * code when the request cannot be answered — the client panel turns that into a
 * localized message instead of a crash.
 */
import type { Context } from '@deepseek-ai/cordis'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { GREETING_MAX, NAME_MAX, REMOTE_NAMESPACE } from '../shared'
import type { GreetRequest, GreetResult } from '../shared'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The greeting request was malformed: a wrong type or an overlong name. */
    '{{NAMESPACE}}/bad-request': { readonly field?: string }
  }
}

/** Fallback greeting when Config omits it or leaves it blank. */
export const DEFAULT_GREETING = 'Hello'

/** Resolved plugin settings. */
export interface GreetingConfig {
  /** Greeting prefix; blank falls back to {@link DEFAULT_GREETING}. */
  readonly greeting?: string
}

/**
 * The greeting prefix one service uses: trimmed, a blank value falls back to the
 * default, and an overlong value is cut to {@link GREETING_MAX} characters so a single
 * setting cannot make every reply enormous.
 * @param config - resolved settings, or undefined in tests and bare callers.
 * @returns a non-empty greeting prefix.
 */
function greetingOf(config: GreetingConfig | undefined): string {
  const raw = typeof config?.greeting === 'string' ? config.greeting.trim() : ''
  if (raw.length === 0) return DEFAULT_GREETING
  return raw.length > GREETING_MAX ? raw.slice(0, GREETING_MAX) : raw
}

/**
 * Host side of {{TITLE}}: answers the sidebar panel's greeting requests.
 *
 * Registered as the `{{NAMESPACE}}` Cordis service (so the client reaches it as
 * `remote.{{NAMESPACE}}`). The service is created inside the plugin's `apply()`, so it
 * lives exactly as long as the plugin's fiber and is rejected when the plugin unloads.
 */
export class GreetingService extends TypertRemoteService {
  /** Greeting prefix resolved from Config at mount time. */
  private readonly greeting: string

  /**
   * @param ctx - owning Cordis context; the service is rejected when it is disposed.
   * @param config - resolved settings; the greeting prefix is read once at mount.
   */
  constructor(ctx: Context, config: GreetingConfig = {}) {
    super(ctx, REMOTE_NAMESPACE)
    this.greeting = greetingOf(config)
  }

  /**
   * Answer one greeting request.
   * @param request - `{ name? }`: the display name the greeting addresses; omitted or
   *   blank greets the generic "there".
   * @param signal - cancellation channel owned by the gateway.
   * @returns the greeting message and the Host's ISO-8601 timestamp.
   * @throws {RemoteError} `{{NAMESPACE}}/bad-request` when the request shape is invalid
   *   or the name is longer than {@link NAME_MAX} characters.
   */
  @Remote
  async greet(request: GreetRequest, signal: AbortSignal): Promise<GreetResult> {
    signal.throwIfAborted()
    const raw: unknown = request
    if (raw !== undefined && (raw === null || typeof raw !== 'object' || Array.isArray(raw))) {
      throw new RemoteError('{{NAMESPACE}}/bad-request', 'request must be an object', { field: 'request' })
    }
    const candidate = (raw ?? {}) as { readonly name?: unknown }
    if (candidate.name !== undefined && typeof candidate.name !== 'string') {
      throw new RemoteError('{{NAMESPACE}}/bad-request', 'name must be a string', { field: 'name' })
    }
    const name = (candidate.name ?? '').trim()
    if (name.length > NAME_MAX) {
      throw new RemoteError(
        '{{NAMESPACE}}/bad-request',
        `name is too long (${name.length} > ${NAME_MAX} characters)`,
        { field: 'name' },
      )
    }
    const who = name.length > 0 ? name : 'there'
    return { message: `${this.greeting}, ${who}!`, at: new Date().toISOString() }
  }
}
