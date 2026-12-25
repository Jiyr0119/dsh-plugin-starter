/**
 * Host behavior: `Config` resolves the greeting prefix, `apply()` registers the
 * `{{NAMESPACE}}` Remote service, and `greet()` answers with the configured greeting
 * and an ISO timestamp — defaulting the name, refusing malformed requests with the
 * stable `bad-request` code, and honoring cancellation.
 */
import { Context } from '@deepseek-ai/cordis'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { describe, expect, it } from 'vitest'
import { Config, apply } from '../src/index'
import { DEFAULT_GREETING, GreetingService } from '../src/host/remote'
import { GREETING_MAX, NAME_MAX, REMOTE_NAMESPACE } from '../src/shared'

/** A live signal, as the gateway supplies one. */
const live = (): AbortSignal => new AbortController().signal

/** Mount the Host entry on a fresh Cordis context and return the registered service. */
function mount(config: { greeting?: string } = {}): GreetingService {
  const ctx = new Context()
  apply(ctx, config)
  const service = ctx.get(REMOTE_NAMESPACE) as GreetingService | undefined
  expect(service, `apply() must register the ${REMOTE_NAMESPACE} service`).toBeInstanceOf(GreetingService)
  return service as GreetingService
}

describe('greet', () => {
  it('resolves defaults and explicit values through Config', () => {
    expect(Config({})).toEqual({ greeting: 'Hello' })
    expect(Config({ greeting: 'Hi' })).toEqual({ greeting: 'Hi' })
  })

  it('answers with the configured greeting, the name and an ISO timestamp', async () => {
    const service = mount({ greeting: 'Hi' })
    const result = await service.greet({ name: 'Ada' }, live())
    expect(result.message).toBe('Hi, Ada!')
    expect(Number.isNaN(Date.parse(result.at))).toBe(false)
  })

  it('greets "there" for an omitted or blank name and falls back to the default greeting', async () => {
    const service = mount()
    for (const request of [{}, { name: '   ' }]) {
      const result = await service.greet(request, live())
      expect(result.message).toBe(`${DEFAULT_GREETING}, there!`)
    }
    // A blank configured greeting is the same as none; an overlong one is cut so one
    // setting cannot make every reply enormous.
    expect((await mount({ greeting: '   ' }).greet({ name: 'Ada' }, live())).message).toBe(`${DEFAULT_GREETING}, Ada!`)
    const long = await mount({ greeting: 'G'.repeat(GREETING_MAX + 10) }).greet({ name: 'Ada' }, live())
    expect(long.message).toBe(`${'G'.repeat(GREETING_MAX)}, Ada!`)
  })

  it('refuses malformed requests and overlong names with the bad-request code', async () => {
    const service = mount()
    const cases: { request: unknown, field: string }[] = [
      { request: { name: 42 }, field: 'name' },
      { request: { name: 'x'.repeat(NAME_MAX + 1) }, field: 'name' },
      { request: ['Ada'], field: 'request' },
    ]
    for (const { request, field } of cases) {
      const failure = await service.greet(request as never, live()).catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(RemoteError)
      expect((failure as RemoteError).code).toBe('{{NAMESPACE}}/bad-request')
      expect((failure as RemoteError).details).toEqual({ field })
    }
  })

  it('honours cancellation before doing any work', async () => {
    const service = mount()
    const controller = new AbortController()
    controller.abort()
    await expect(service.greet({ name: 'Ada' }, controller.signal)).rejects.toThrow(/abort/iu)
  })
})
