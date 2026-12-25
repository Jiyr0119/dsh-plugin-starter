/**
 * Client-side Remote access: the handwritten descriptor and strict codecs accept the
 * shape the Host returns and reject anything else, and `callGreet` flattens every
 * failure into a renderable outcome instead of letting a raw error reach the panel.
 */
import { describe, expect, it, vi } from 'vitest'
import { GREET_CONTRIBUTION, callGreet } from '../src/client/remote'
import type { GreetFace } from '../src/client/remote'
import { NAME_MAX, PACKAGE_NAME, REMOTE_NAMESPACE } from '../src/shared'

const RESULT = { message: 'Hi, Ada!', at: '2026-01-01T00:00:00.000Z' }

/** A namespace face answering every call with the given envelope. */
function faceReturning(envelope: unknown): GreetFace {
  return { greet: async () => envelope as never }
}

describe('GREET_CONTRIBUTION', () => {
  it('describes one unary greet method on this namespace with strict codecs', () => {
    expect(GREET_CONTRIBUTION.package).toBe(PACKAGE_NAME)
    expect(GREET_CONTRIBUTION.descriptors).toHaveLength(1)
    const descriptor = GREET_CONTRIBUTION.descriptors[0]
    expect(descriptor).toMatchObject({
      id: `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/greet`,
      service: REMOTE_NAMESPACE,
      namespace: REMOTE_NAMESPACE,
      method: 'greet',
      invocation: { kind: 'direct' },
      cancellation: { parameter: 'signal' },
    })
    // No `mode` field: unary, not a stream.
    expect((descriptor as { mode?: unknown } | undefined)?.mode).toBeUndefined()
    expect(descriptor?.parameters).toHaveLength(1)
    expect(descriptor?.parameters[0]).toMatchObject({ name: 'request', wire: 'request', source: 'json' })
    expect(descriptor?.parameters[0]?.codec.mode).toBe('strict')
    expect(descriptor?.result.mode).toBe('strict')
    expect(typeof descriptor?.parameters[0]?.codec.create).toBe('function')
    expect(typeof descriptor?.result.create).toBe('function')
  })

  it('validates the request and result payloads with its strict codecs', () => {
    const descriptor = GREET_CONTRIBUTION.descriptors[0]
    const parseRequest = descriptor?.parameters[0]?.codec.create().parse
    const parseResult = descriptor?.result.create().parse
    expect(parseRequest?.({ name: 'Ada' })).toEqual({ name: 'Ada' })
    expect(parseRequest?.({})).toEqual({})
    expect(() => parseRequest?.({ name: 42 })).toThrow(/must be a string/u)
    expect(() => parseRequest?.({ name: 'x'.repeat(NAME_MAX + 1) })).toThrow(/at most/u)
    expect(parseResult?.(RESULT)).toEqual(RESULT)
    expect(() => parseResult?.({ message: 42, at: RESULT.at })).toThrow(/greet\.result\.message/u)
    expect(() => parseResult?.({ message: 'hi', at: 'not-a-date' })).toThrow(/ISO timestamp/u)
  })
})

describe('callGreet', () => {
  it('reports no-remote while the namespace is not mounted', async () => {
    await expect(callGreet(null, 'Ada')).resolves.toMatchObject({ ok: false, code: 'no-remote' })
  })

  it('sends the name and returns the parsed reply', async () => {
    const greet = vi.fn(async () => ({ ok: true as const, value: RESULT }))
    const outcome = await callGreet({ greet }, 'Ada')
    expect(greet).toHaveBeenCalledWith({ name: 'Ada' })
    expect(outcome).toEqual({ ok: true, result: RESULT })
  })

  it('keeps a Host refusal code and message so the panel can show it', async () => {
    const outcome = await callGreet(faceReturning({ ok: false, error: { code: '{{NAMESPACE}}/bad-request', message: 'name must be a string' } }), 'Ada')
    expect(outcome).toEqual({ ok: false, code: '{{NAMESPACE}}/bad-request', error: 'name must be a string' })
  })

  it('maps a malformed reply, an overlong request and a transport throw to bad-response', async () => {
    await expect(callGreet(faceReturning({ ok: true, value: { message: 42, at: RESULT.at } }), 'Ada'))
      .resolves.toMatchObject({ ok: false, code: 'bad-response' })
    const greet = vi.fn(async () => ({ ok: true as const, value: RESULT }))
    await expect(callGreet({ greet }, 'x'.repeat(NAME_MAX + 1))).resolves.toMatchObject({ ok: false, code: 'bad-response' })
    expect(greet).not.toHaveBeenCalled()
    const throwing: GreetFace = { greet: async () => { throw new Error('socket closed') } }
    const outcome = await callGreet(throwing, 'Ada')
    expect(outcome).toMatchObject({ ok: false, code: 'bad-response', error: 'socket closed' })
  })
})
