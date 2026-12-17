/**
 * The Host half, executed rather than merely imported.
 *
 * `smoke-client.mjs` proves the browser bundle wires up; nothing proved that the
 * Remote service behind it answers correctly. These cases mount the real
 * `StarterService` on a real Cordis `Context` and drive both wire shapes the way the
 * gateway does: a unary call with a cancellation signal, and a stream the caller can
 * abort mid-flight.
 */
import { Context } from '@deepseek-ai/cordis'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { describe, expect, it } from 'vitest'
import { DEFAULT_TICKS, STARTER_NAMESPACE } from '../src/shared'
import type { WatchTick } from '../src/shared'
import { StarterService } from '../src/host/remote'
import type { StarterConfig } from '../src/index'

/** Mount a service on a fresh root context; the context is discarded with the test. */
const mount = (config?: StarterConfig): StarterService => new StarterService(new Context(), config)

/** A live signal, as the gateway supplies one. */
const live = (): AbortSignal => new AbortController().signal

/** A mutable settings field, matching what schemastery hands the Host for `.volatile()`. */
const field = <T>(initial: T): { get(): T, set(next: T): void } => {
  let current = initial
  return { get: () => current, set (next) { current = next } }
}

/** Drain a stream into an array. */
const collect = async (source: AsyncIterable<WatchTick>): Promise<WatchTick[]> => {
  const ticks: WatchTick[] = []
  for await (const tick of source) ticks.push(tick)
  return ticks
}

describe('StarterService', () => {
  it('registers its namespace on the Typert binding', () => {
    expect(mount().typertRemote.namespace).toBe(STARTER_NAMESPACE)
  })

  describe('inspect', () => {
    it('checks the installed package this service was loaded from', async () => {
      const report = await mount().inspect({}, live())
      // The test runs from the package root, so the report describes this package —
      // whatever it was named: a generated plugin's directory is not the starter's.
      expect(report.root).toBe(process.cwd())
      expect(report.findings.length).toBeGreaterThanOrEqual(8)
      expect(report.findings.every((item) => item.id.length > 0)).toBe(true)
      expect(Number.isNaN(Date.parse(report.checkedAt))).toBe(false)
    })

    it('honours the cancellation channel like every other method', async () => {
      const controller = new AbortController()
      controller.abort()
      await expect(mount().inspect({}, controller.signal)).rejects.toBeTruthy()
    })
  })

  describe('describe', () => {
    it('reports the Host process it runs in', async () => {
      const diagnostics = await mount().describe(live())
      expect(diagnostics.node).toBe(process.versions.node)
      expect(diagnostics.platform).toBe(process.platform)
      expect(diagnostics.arch).toBe(process.arch)
      expect(diagnostics.pid).toBe(process.pid)
      expect(Number.isNaN(Date.parse(diagnostics.at))).toBe(false)
      expect(Number.isNaN(Date.parse(diagnostics.startedAt))).toBe(false)
      expect(diagnostics.workspace).toBe(process.cwd())
    })

    it('reads the volatile workspace switch at call time', async () => {
      const showWorkspacePath = field(true)
      const service = mount({ showWorkspacePath })
      expect((await service.describe(live())).workspace).toBe(process.cwd())
      showWorkspacePath.set(false)
      expect((await service.describe(live())).workspace).toBeNull()
    })

    it('honours cancellation before doing any work', async () => {
      const controller = new AbortController()
      controller.abort()
      await expect(mount().describe(controller.signal)).rejects.toThrow(/abort/iu)
    })
  })

  describe('watch', () => {
    it('streams the configured number of ticks', async () => {
      const ticks = await collect(mount({ ticks: 3, tickIntervalMs: 0 }).watch({}, live()))
      expect(ticks.map((tick) => tick.index)).toEqual([1, 2, 3])
      expect(Number.isNaN(Date.parse(ticks[0]?.at ?? ''))).toBe(false)
    })

    it('defaults to the plugin setting and lets the request override it', async () => {
      const service = mount({ tickIntervalMs: 0 })
      expect(await collect(service.watch({}, live()))).toHaveLength(DEFAULT_TICKS)
      expect(await collect(service.watch({ ticks: 2 }, live()))).toHaveLength(2)
    })

    it('stops mid-stream when the caller aborts', async () => {
      const controller = new AbortController()
      const service = mount({ ticks: 10, tickIntervalMs: 5 })
      const received: WatchTick[] = []
      const failure = await (async () => {
        try {
          for await (const tick of service.watch({}, controller.signal)) {
            received.push(tick)
            if (tick.index === 2) controller.abort()
          }
          return null
        } catch (error) {
          return error
        }
      })()
      expect(failure).toBeInstanceOf(Error)
      expect(received.length).toBeLessThan(10)
    })

    it('maps a malformed request onto the declared RemoteError code', async () => {
      const error = await collect(mount({ tickIntervalMs: 0 }).watch({ ticks: 'many' } as never, live()))
        .catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(RemoteError)
      expect((error as RemoteError).code).toBe(`${STARTER_NAMESPACE}/bad-request`)
      expect((error as RemoteError).details).toEqual({ field: 'ticks' })
    })
  })
})
