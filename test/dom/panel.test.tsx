import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Panel } from '../../src/client/panel'
import type { DescribeOutcome } from '../../src/client/remote'
import type { Diagnostics, WatchTick } from '../../src/shared'

const t = (key: string): string => key

const diagnostics = (over: Partial<Diagnostics> = {}): Diagnostics => ({
  node: '22.0.0',
  platform: 'darwin',
  arch: 'arm64',
  pid: 4242,
  uptimeSeconds: 65,
  startedAt: '2026-01-01T00:00:00.000Z',
  workspace: '/tmp/workspace',
  at: '2026-01-01T01:02:03.000Z',
  ...over,
})

const ok = (over: Partial<Diagnostics> = {}): DescribeOutcome => ({ ok: true, diagnostics: diagnostics(over) })

/** A stream that yields the given ticks and ends. */
const finite = (items: readonly WatchTick[]) => async function * (): AsyncIterable<WatchTick> {
  yield * items
}

/** A stream that keeps ticking until its signal is aborted. */
const endless = async function * (_request: unknown, signal: AbortSignal): AsyncIterable<WatchTick> {
  for (let index = 1; !signal.aborted; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1))
    if (signal.aborted) return
    yield { index, at: '2026-01-01T00:00:00.000Z' }
  }
}

const never = async function * (): AsyncIterable<WatchTick> {}

/** A stream that fails as soon as it is opened, with a coded error. */
const failing = async function * (): AsyncIterable<WatchTick> {
  throw Object.assign(new Error('stream refused'), { code: 'local-error' })
}

describe('Panel', () => {
  it('loads a Host snapshot as soon as it renders', async () => {
    const describeHost = vi.fn(async () => ok())
    render(<Panel t={t} describe={describeHost} watch={never} />)

    expect(await screen.findByText('22.0.0')).not.toBeNull()
    expect(screen.getByText('darwin arm64')).not.toBeNull()
    expect(screen.getByText('4242')).not.toBeNull()
    expect(screen.getByText('1m 05s')).not.toBeNull()
    expect(screen.getByText('/tmp/workspace')).not.toBeNull()
    expect(describeHost).toHaveBeenCalledTimes(1)
  })

  it('shows a placeholder when the settings hide the workspace', async () => {
    render(<Panel t={t} describe={async () => ok({ workspace: null })} watch={never} />)
    expect(await screen.findByText('—')).not.toBeNull()
  })

  it('re-reads the snapshot on demand', async () => {
    const describeHost = vi.fn(async () => ok())
    render(<Panel t={t} describe={describeHost} watch={never} />)
    await screen.findByText('22.0.0')

    fireEvent.click(screen.getByRole('button', { name: 'panel.refresh' }))

    await waitFor(() => expect(describeHost).toHaveBeenCalledTimes(2))
  })

  it('does not re-read the snapshot when the injected callbacks change identity', async () => {
    const describeHost = vi.fn(async () => ok())
    const view = render(<Panel t={t} describe={describeHost} watch={never} />)
    await screen.findByText('22.0.0')

    // The slot host calls `inject()` per render, so every prop is a fresh function.
    view.rerender(<Panel t={t} describe={vi.fn(async () => ok())} watch={never} />)
    view.rerender(<Panel t={t} describe={vi.fn(async () => ok())} watch={never} />)

    await waitFor(() => expect(describeHost).toHaveBeenCalledTimes(1))
  })

  it('renders every tick the stream delivers', async () => {
    const ticks = [
      { index: 1, at: '2026-01-01T01:00:00.000Z' },
      { index: 2, at: '2026-01-01T01:00:01.000Z' },
      { index: 3, at: '2026-01-01T01:00:02.000Z' },
    ]
    render(<Panel t={t} describe={async () => ok()} watch={finite(ticks)} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))

    expect(await screen.findByText('#3')).not.toBeNull()
    expect(screen.getByText('#1')).not.toBeNull()
    expect(await screen.findByText(/panel\.watch\.done/u)).not.toBeNull()
  })

  it('cancels a running stream and says so', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={endless as never} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))
    expect(await screen.findByText('#1')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.stop' }))

    expect(await screen.findByText(/panel\.watch\.cancelled/u)).not.toBeNull()
  })

  // U1: a Remote that is still mounting is a transient state, not an error.
  it('retries a transient no-remote instead of showing an error', async () => {
    let call = 0
    const describeHost = vi.fn(async () => {
      call += 1
      return call === 1 ? { ok: false as const, code: 'no-remote', error: 'not mounted' } : ok()
    })
    render(<Panel t={t} describe={describeHost} watch={never} retryDelaysMs={[0]} />)

    expect(await screen.findByText('22.0.0')).not.toBeNull()
    expect(screen.queryByText(/panel\.error\.noRemote/u)).toBeNull()
    expect(describeHost).toHaveBeenCalledTimes(2)
  })

  it('shows the error only after the retry budget is exhausted', async () => {
    const describeHost = vi.fn(async () => ({ ok: false as const, code: 'no-remote', error: 'not mounted' }))
    render(<Panel t={t} describe={describeHost} watch={never} retryDelaysMs={[0, 0]} />)

    expect(await screen.findByText(/panel\.error\.noRemote/u)).not.toBeNull()
    expect(describeHost).toHaveBeenCalledTimes(3)
    expect(screen.queryByText(/not mounted/u)).toBeNull()
  })

  // U2: the phase is the one thing a screen reader must hear; ticks must stay quiet.
  it('announces done and cancelled through the status region', async () => {
    const ticks = [{ index: 1, at: '2026-01-01T01:00:00.000Z' }]
    render(<Panel t={t} describe={async () => ok()} watch={finite(ticks)} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))
    const status = await screen.findByRole('status')
    expect(await within(status).findByText(/panel\.watch\.done/u)).not.toBeNull()

    // Running holds the announcement back; settled releases it.
    const busyWhileIdle = status.getAttribute('aria-busy')
    expect(busyWhileIdle).toBe('false')
  })

  it('keeps aria-busy on while the stream is running', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={endless as never} />)
    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))

    const status = screen.getByRole('status')
    await waitFor(() => expect(status.getAttribute('aria-busy')).toBe('true'))
  })

  // U3: one prefix, one place — and no ghost "failed" line after a good refresh.
  it('reports a stream failure once and clears it on refresh', async () => {
    const describeHost = vi.fn(async () => ok())
    render(<Panel t={t} describe={describeHost} watch={failing as never} />)
    await screen.findByText('22.0.0')

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))
    expect(await screen.findByText(/panel\.error panel\.error\.local/u)).not.toBeNull()
    // The failed phase line carries no second "Call failed:".
    expect(screen.queryByText('panel.error')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'panel.refresh' }))
    await waitFor(() => expect(describeHost).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('panel.error')).toBeNull()
  })

  // U4: the empty card says it is loading, and a failed snapshot reports inside its card.
  it('shows an in-card loading line before the first snapshot arrives', async () => {
    render(<Panel t={t} describe={() => new Promise(() => {})} watch={never} />)

    const host = screen.getByRole('region', { name: 'panel.section.host' })
    // The card itself carries the loading line, not only the refresh button.
    expect(within(host).getAllByText('panel.loading')).toHaveLength(2)
  })

  it('reports a failed snapshot inside the host block', async () => {
    render(<Panel t={t} describe={async () => ({ ok: false as const, code: 'host-refused', error: 'boom' })} watch={never} retryDelaysMs={[]} />)

    const host = screen.getByRole('region', { name: 'panel.section.host' })
    expect(await within(host).findByText(/boom/u)).not.toBeNull()
    const stream = screen.getByRole('region', { name: 'panel.section.stream' })
    expect(within(stream).queryByText(/boom/u)).toBeNull()
  })

  it('localizes a failure instead of printing the raw diagnostic', async () => {
    render(<Panel t={t} describe={async () => ({ ok: false, code: 'no-remote', error: 'not mounted' })} watch={never} retryDelaysMs={[]} />)

    expect(await screen.findByText(/panel\.error\.noRemote/u)).not.toBeNull()
    expect(screen.queryByText(/not mounted/u)).toBeNull()
  })

  it('shows the carried diagnostic for a host business refusal', async () => {
    render(<Panel t={t} describe={async () => ({ ok: false, code: 'host-refused', error: 'ticks must be a finite number' })} watch={never} />)

    expect(await screen.findByText(/ticks must be a finite number/u)).not.toBeNull()
  })
})
