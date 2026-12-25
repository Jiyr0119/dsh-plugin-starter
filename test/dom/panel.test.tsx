import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Panel } from '../../src/client/panel'
import { STARTER_CONTRIBUTION, StarterCallError, callInstall } from '../../src/client/remote'
import type { ContractOutcome, DescribeOutcome, ScaffoldOutcome, StarterFace } from '../../src/client/remote'
import { PLUGIN_TEMPLATES, STARTER_NAMESPACE } from '../../src/shared'
import type { Diagnostics, InstallDoneEvent, InstallEvent, InstallRequest, ScaffoldRequest, WatchTick } from '../../src/shared'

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

const report = (over: Partial<ContractOutcome & { ok: true }> = {}): ContractOutcome => ({
  ok: true,
  report: {
    checkedAt: '2026-01-01T00:00:00.000Z',
    package: '@x/y',
    root: '/tmp/pkg',
    findings: [
      { id: 'identity.bundle-id', level: 'pass', detail: 'bundle id @x/y' },
      { id: 'locale.meta', level: 'warn', detail: 'zh: meta.title is empty', fix: 'fill meta.title' },
      { id: 'manifest.patch', level: 'fail', detail: 'scoped name is unquoted', fix: 'quote it' },
    ],
  },
  ...over,
})

const inspectOk = async (): Promise<ContractOutcome> => report()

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

/**
 * Testing Library matches text nodes, while the new panel composes one line from
 * several fragments ("Node 22.0.0 · darwin arm64 · …"). Matching the element's whole
 * text keeps those assertions readable.
 */
const containing = (fragment: string) => (content: string): boolean => content.includes(fragment)

/** A successful generator run that writes one known directory. */
const scaffolded = (directory = '/tmp/todo-panel'): ScaffoldOutcome => ({
  ok: true,
  result: { ok: true, directory, output: 'created 42 files' },
})

/**
 * One successful install round: every stage starts and succeeds, then the terminal
 * `done` event. Overrides let a case flip `restartRequired` or rename the package.
 */
const installSuccess = (over: Partial<InstallDoneEvent> = {}): readonly InstallEvent[] => [
  { kind: 'stage', stage: 'deps', status: 'start' },
  { kind: 'stage', stage: 'deps', status: 'ok', detail: 'dependencies installed' },
  { kind: 'stage', stage: 'build', status: 'start' },
  { kind: 'stage', stage: 'build', status: 'ok', detail: 'bundle built' },
  { kind: 'stage', stage: 'register', status: 'start' },
  { kind: 'stage', stage: 'register', status: 'ok', detail: 'plugin enabled' },
  { kind: 'stage', stage: 'verify', status: 'start' },
  { kind: 'stage', stage: 'verify', status: 'ok', detail: 'listed and enabled' },
  { kind: 'done', ok: true, name: '@acme/todo-panel', directory: '/tmp/todo-panel', message: 'installed and enabled', ...over },
]

/** One failed install round: the first stage fails with output, then `done` carries the code. */
const installFailure = (code: string, message: string, output = ''): readonly InstallEvent[] => [
  { kind: 'stage', stage: 'deps', status: 'start' },
  {
    kind: 'stage',
    stage: 'deps',
    status: 'failed',
    detail: 'pnpm install exited 1',
    ...(output === '' ? {} : { output }),
  },
  { kind: 'done', ok: false, name: '@acme/todo-panel', directory: '/tmp/todo-panel', code, message },
]

/**
 * Build an install stream double that plays one scripted event list per call and
 * records the request and signal of every call on the returned mock.
 */
function scriptedInstall(...rounds: readonly (readonly InstallEvent[])[]) {
  let round = 0
  return vi.fn((_request: InstallRequest, _signal: AbortSignal): AsyncIterable<InstallEvent> => {
    const events = rounds[Math.min(round, rounds.length - 1)] ?? []
    round += 1
    return (async function * (): AsyncIterable<InstallEvent> {
      yield * events
    })()
  })
}

/** Fill the two required generator fields and submit, waiting for the success output. */
async function fillAndGenerate(): Promise<void> {
  fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
  fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
  fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))
  await screen.findByText('/tmp/todo-panel')
}


describe('Panel', () => {
  it('loads a Host snapshot as soon as it renders', async () => {
    const describeHost = vi.fn(async () => ok())
    render(<Panel t={t} describe={describeHost} watch={never} inspect={inspectOk} />)

    expect(await screen.findByText(containing('Node 22.0.0'))).not.toBeNull()
    expect(screen.getByText(containing('darwin arm64'))).not.toBeNull()
    expect(screen.getByText(containing('1m 05s'))).not.toBeNull()
    expect(screen.getByText('/tmp/workspace')).not.toBeNull()
    expect(describeHost).toHaveBeenCalledTimes(1)
  })

  it('says the wire is connected once the snapshot lands', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} />)
    expect(await screen.findByText('panel.status.connected')).not.toBeNull()
  })

  it('says the wire is disconnected when the Host refuses', async () => {
    render(<Panel t={t} describe={async () => ({ ok: false as const, code: 'host-refused', error: 'boom' })} watch={never} inspect={inspectOk} retryDelaysMs={[]} />)
    expect(await screen.findByText('panel.status.disconnected')).not.toBeNull()
  })

  it('shows a placeholder when the settings hide the workspace', async () => {
    render(<Panel t={t} describe={async () => ok({ workspace: null })} watch={never} inspect={inspectOk} />)
    expect(await screen.findByText('—')).not.toBeNull()
  })

  it('re-reads the snapshot on demand', async () => {
    const describeHost = vi.fn(async () => ok())
    render(<Panel t={t} describe={describeHost} watch={never} inspect={inspectOk} />)
    await screen.findByText(containing('Node 22.0.0'))

    fireEvent.click(screen.getByRole('button', { name: 'panel.refresh' }))

    await waitFor(() => expect(describeHost).toHaveBeenCalledTimes(2))
  })

  it('does not re-read the snapshot when the injected callbacks change identity', async () => {
    const describeHost = vi.fn(async () => ok())
    const view = render(<Panel t={t} describe={describeHost} watch={never} inspect={inspectOk} />)
    await screen.findByText(containing('Node 22.0.0'))

    // The slot host calls `inject()` per render, so every prop is a fresh function.
    view.rerender(<Panel t={t} describe={vi.fn(async () => ok())} watch={never} inspect={inspectOk} />)
    view.rerender(<Panel t={t} describe={vi.fn(async () => ok())} watch={never} inspect={inspectOk} />)

    await waitFor(() => expect(describeHost).toHaveBeenCalledTimes(1))
  })

  it('renders every tick the stream delivers', async () => {
    const ticks = [
      { index: 1, at: '2026-01-01T01:00:00.000Z' },
      { index: 2, at: '2026-01-01T01:00:01.000Z' },
      { index: 3, at: '2026-01-01T01:00:02.000Z' },
    ]
    const view = render(<Panel t={t} describe={async () => ok()} watch={finite(ticks)} inspect={inspectOk} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))

    await waitFor(() => expect(view.container.querySelectorAll('[data-tick]')).toHaveLength(3))
    expect(await screen.findByText(/panel\.watch\.done/u)).not.toBeNull()
  })

  it('cancels a running stream and says so', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={endless as never} inspect={inspectOk} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))
    expect(await screen.findByText(/panel\.watch\.running/u)).not.toBeNull()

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
    render(<Panel t={t} describe={describeHost} watch={never} inspect={inspectOk} retryDelaysMs={[0]} />)

    expect(await screen.findByText(containing('Node 22.0.0'))).not.toBeNull()
    expect(screen.queryByText(/panel\.error\.noRemote/u)).toBeNull()
    expect(describeHost).toHaveBeenCalledTimes(2)
  })

  it('shows the error only after the retry budget is exhausted', async () => {
    const describeHost = vi.fn(async () => ({ ok: false as const, code: 'no-remote', error: 'not mounted' }))
    render(<Panel t={t} describe={describeHost} watch={never} inspect={inspectOk} retryDelaysMs={[0, 0]} />)

    expect(await screen.findByText(/panel\.error\.noRemote/u)).not.toBeNull()
    expect(describeHost).toHaveBeenCalledTimes(3)
    expect(screen.queryByText(/not mounted/u)).toBeNull()
  })

  // U2: the phase is the one thing a screen reader must hear; ticks must stay quiet.
  it('announces done and cancelled through the status region', async () => {
    const ticks = [{ index: 1, at: '2026-01-01T01:00:00.000Z' }]
    render(<Panel t={t} describe={async () => ok()} watch={finite(ticks)} inspect={inspectOk} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))
    const stream = screen.getByRole('region', { name: 'panel.step.stream.title' })
    const status = await within(stream).findByRole('status')
    expect(await within(status).findByText(/panel\.watch\.done/u)).not.toBeNull()

    // Running holds the announcement back; settled releases it.
    const busyWhileIdle = status.getAttribute('aria-busy')
    expect(busyWhileIdle).toBe('false')
  })

  it('keeps aria-busy on while the stream is running', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={endless as never} inspect={inspectOk} />)
    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))

    const status = within(screen.getByRole('region', { name: 'panel.step.stream.title' })).getByRole('status')
    await waitFor(() => expect(status.getAttribute('aria-busy')).toBe('true'))
  })

  // U3: one prefix, one place — and no ghost "failed" line after a good refresh.
  it('reports a stream failure once and clears it on refresh', async () => {
    const describeHost = vi.fn(async () => ok())
    render(<Panel t={t} describe={describeHost} watch={failing as never} inspect={inspectOk} />)
    await screen.findByText(containing('Node 22.0.0'))

    fireEvent.click(screen.getByRole('button', { name: 'panel.watch.start' }))
    expect(await screen.findByText(containing('panel.error panel.error.local'))).not.toBeNull()
    // The failed phase line carries no second "Call failed:".
    expect(screen.queryByText('panel.error')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'panel.refresh' }))
    await waitFor(() => expect(describeHost).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('panel.error')).toBeNull()
  })

  // U4: the empty card says it is loading, and a failed snapshot reports inside its card.
  it('shows an in-card loading line before the first snapshot arrives', async () => {
    render(<Panel t={t} describe={() => new Promise(() => {})} watch={never} inspect={inspectOk} />)

    const host = screen.getByRole('region', { name: 'panel.step.host.title' })
    // The card itself carries the loading line, not only the refresh button.
    expect(within(host).getAllByText('panel.loading')).toHaveLength(2)
  })

  it('reports a failed snapshot inside its own step', async () => {
    render(<Panel t={t} describe={async () => ({ ok: false as const, code: 'host-refused', error: 'boom' })} watch={never} inspect={inspectOk} retryDelaysMs={[]} />)

    const host = screen.getByRole('region', { name: 'panel.step.host.title' })
    expect(await within(host).findByText(/boom/u)).not.toBeNull()
    const stream = screen.getByRole('region', { name: 'panel.step.stream.title' })
    expect(within(stream).queryByText(/boom/u)).toBeNull()
  })

  it('localizes a failure instead of printing the raw diagnostic', async () => {
    render(<Panel t={t} describe={async () => ({ ok: false, code: 'no-remote', error: 'not mounted' })} watch={never} inspect={inspectOk} retryDelaysMs={[]} />)

    expect(await screen.findByText(/panel\.error\.noRemote/u)).not.toBeNull()
    expect(screen.queryByText(/not mounted/u)).toBeNull()
  })

  it('shows the carried diagnostic for a host business refusal', async () => {
    render(<Panel t={t} describe={async () => ({ ok: false, code: 'host-refused', error: 'ticks must be a finite number' })} watch={never} inspect={inspectOk} />)

    expect(await screen.findByText(/ticks must be a finite number/u)).not.toBeNull()
  })

  // Step 3 is the reason the template exists: the commands must be there and copyable.
  it('hands over the next step: the two files and the command that rebuilds them', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} />)
    // One row is a shell command; the other is a pair of paths with nothing to copy.
    expect(screen.getAllByRole('button', { name: /panel\.copy/u })).toHaveLength(1)
    expect(screen.getByText(containing('src/host/remote.ts'))).not.toBeNull()
    expect(screen.getByText(containing('dsh plugin add'))).not.toBeNull()
    // A generated package has no generator, so this panel must never name one.
    expect(screen.queryByText(containing('scaffold.mjs'))).toBeNull()
  })

  it('copies a command and confirms it in place', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} />)
    const copies = screen.getAllByRole('button', { name: /panel\.copy/u })
    // 03 hands over the report first; the command lives in 04.
    fireEvent.click(copies[copies.length - 1] as HTMLElement)

    await waitFor(() => expect(screen.getAllByRole('button', { name: /panel\.copied/u })).toHaveLength(1))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('dsh plugin add'))
  })

  it('announces a successful copy through one persistent live region', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const view = render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} />)
    await screen.findByText(containing('dsh plugin add'))
    const copies = screen.getAllByRole('button', { name: /panel\.copy/u })
    fireEvent.click(copies[copies.length - 1] as HTMLElement)

    const status = view.container.querySelector('[data-copy-status]')
    expect(status?.getAttribute('role')).toBe('status')
    expect(status?.getAttribute('aria-live')).toBe('polite')
    await waitFor(() => expect(status?.textContent).toContain('panel.copied'))
  })

  it('announces a refused clipboard instead of staying silent', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => { throw new Error('clipboard denied') })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const view = render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} />)
    await screen.findByText(containing('dsh plugin add'))
    const copies = screen.getAllByRole('button', { name: /panel\.copy/u })
    fireEvent.click(copies[copies.length - 1] as HTMLElement)

    const status = view.container.querySelector('[data-copy-status]')
    await waitFor(() => expect(status?.textContent).toContain('panel.copy.failed'))
  })
})

describe('contract check', () => {
  it('renders every finding with its level and counts them', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={async () => report()} />)

    expect(await screen.findByText('panel.contract.id.identity.bundle-id')).not.toBeNull()
    expect(screen.getByText('panel.contract.id.manifest.patch')).not.toBeNull()
    const section = screen.getByRole('region', { name: 'panel.step.contract.title' })
    expect(within(section).getByText(/panel\.contract\.pass 1/u).textContent)
      .toContain('panel.contract.warn 1')
    expect(within(section).getByText(/panel\.contract\.fail 1/u)).not.toBeNull()
    // Not every check passed, so the failure's detail is visible next to its row.
    expect(within(section).getByText('scoped name is unquoted')).not.toBeNull()

    // A11y (WCAG 1.4.1): the level is a word in the row, not only a coloured dot.
    const rows = [...section.querySelectorAll('li[data-level]')]
    expect(rows.map((row) => row.getAttribute('data-level'))).toEqual(['pass', 'warn', 'fail'])
    for (const row of rows) {
      const levels = [...row.querySelectorAll('span[data-level]')]
      expect(levels, 'each row carries a visible level word').toHaveLength(1)
      expect(levels[0]?.textContent, 'each row spells its level out').toBe(`panel.contract.${row.getAttribute('data-level')}`)
    }
    // The finished report is announced politely, not only drawn.
    const summary = within(section).getByRole('status')
    expect(summary.getAttribute('aria-live')).toBe('polite')
    expect(summary.textContent).toContain('panel.contract.fail 1')
  })

  it('reports a failed inspection inside the contract step, not elsewhere', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={async () => ({ ok: false, code: 'no-remote', error: 'not mounted' })} retryDelaysMs={[]} />)

    const section = screen.getByRole('region', { name: 'panel.step.contract.title' })
    expect(await within(section).findByText(/panel\.error\.noRemote/u)).not.toBeNull()
    expect(screen.queryByText(/not mounted/u)).toBeNull()
  })

  it('copies the report as text a reader can paste into an issue', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={async () => report()} />)
    await screen.findByText('panel.contract.id.manifest.patch')
    const [first] = screen.getAllByRole('button', { name: /panel\.copy/u })
    fireEvent.click(first as HTMLElement)

    await waitFor(() => expect(writeText).toHaveBeenCalled())
    const copied = String(writeText.mock.calls[0]?.[0] ?? '')
    expect(copied).toContain('checked 2026-01-01T00:00:00.000Z')
    expect(copied).toContain('root /tmp/pkg')
    expect(copied).toContain('fail\tmanifest.patch\tscoped name is unquoted')
  })

  it('leaves the root line out of the copied report when the Host hides paths', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const hidden = async (): Promise<ContractOutcome> => {
      const base = report()
      if (!base.ok) return base
      return { ...base, report: { ...base.report, root: '' } }
    }

    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={hidden} />)
    await screen.findByText('panel.contract.id.manifest.patch')
    const [first] = screen.getAllByRole('button', { name: /panel\.copy/u })
    fireEvent.click(first as HTMLElement)

    await waitFor(() => expect(writeText).toHaveBeenCalled())
    const copied = String(writeText.mock.calls[0]?.[0] ?? '')
    expect(copied).toContain('checked 2026-01-01T00:00:00.000Z')
    expect(copied).not.toContain('root ')
  })

  it('shows the fix next to a finding that needs one', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={async () => report()} />)

    expect(await screen.findByText(containing('panel.contract.fix fill meta.title'))).not.toBeNull()
    expect(screen.getByText(containing('panel.contract.fix quote it'))).not.toBeNull()
    // A passing check carries no fix line: the row stays one line tall.
    expect(screen.queryByText(containing('panel.contract.fix bundle id @x/y'))).toBeNull()
  })

  it('retries a transient no-remote on the contract check instead of showing an error', async () => {
    let calls = 0
    const inspect = vi.fn(async (): Promise<ContractOutcome> => {
      calls += 1
      return calls === 1 ? { ok: false, code: 'no-remote', error: 'not mounted' } : report()
    })
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspect} retryDelaysMs={[0]} />)

    expect(await screen.findByText('panel.contract.id.identity.bundle-id')).not.toBeNull()
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/panel\.error\.noRemote/u)).toBeNull()
  })

  it('clears the previous target report as soon as a new check starts', async () => {
    let calls = 0
    const inspect = vi.fn(async (_target?: string): Promise<ContractOutcome> => {
      calls += 1
      // The second check never settles: the old report must already be gone.
      return calls === 1 ? report() : new Promise<ContractOutcome>(() => {})
    })
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspect}
        listInstalled={async () => ({
          root: '/tmp/node_modules',
          canScaffold: true,
          plugins: [
            { name: '@a/one', version: '1.0.0', client: true },
            { name: '@a/two', version: '2.0.0', client: true },
          ],
        })}
      />,
    )
    expect(await screen.findByText('panel.contract.id.manifest.patch')).not.toBeNull()

    fireEvent.change(await screen.findByRole('combobox'), { target: { value: '@a/two' } })

    await waitFor(() => expect(inspect).toHaveBeenCalledWith('@a/two'))
    expect(screen.queryByText('panel.contract.id.manifest.patch')).toBeNull()
    expect(screen.queryByText(/panel\.contract\.fail 1/u)).toBeNull()
    const section = screen.getByRole('region', { name: 'panel.step.contract.title' })
    expect(within(section).getAllByText('panel.loading').length).toBeGreaterThan(0)
  })
})

describe('plugin generator', () => {
  it('scaffolds a plugin from the name and directory the reader typed', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: true,
      result: { ok: true, directory: '/tmp/todo-panel', output: 'created files\nnext: cd /tmp/todo-panel' },
    }))
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))

    await waitFor(() => expect(scaffold).toHaveBeenCalledWith({
      name: '@acme/todo-panel',
      directory: '~/dsh-plugins/todo-panel',
      template: 'full',
    }))
    // The panel sends `template`; the legacy `hostOnly` flag stays off the wire.
    expect(scaffold.mock.calls[0]?.[0]).not.toHaveProperty('hostOnly')
    // The successful run reports where it wrote, plus the tail of the generator output.
    expect(await screen.findByText('/tmp/todo-panel')).not.toBeNull()
    expect(screen.getByText(containing('next: cd /tmp/todo-panel'))).not.toBeNull()
  })

  it('shows a refused generation as an alert inside the step', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: false,
      code: 'local-error',
      error: 'raw diagnostic that must stay out of the UI',
    }))
    // The Host reports an invalid name as a failed ScaffoldResult, not a Remote error:
    // the panel has to surface that output text too.
    scaffold
      .mockResolvedValueOnce({ ok: false, code: 'local-error', error: 'raw diagnostic that must stay out of the UI' })
      .mockResolvedValueOnce({
        ok: true,
        result: { ok: false, directory: '/tmp/todo-panel', output: 'a target directory is required' },
      })
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    const first = await within(section).findByRole('alert')
    expect(first.textContent).toContain('panel.scaffold.failed')
    expect(first.textContent).toContain('panel.error.local')
    expect(first.textContent).not.toContain('raw diagnostic')

    fireEvent.click(within(section).getByRole('button', { name: 'panel.scaffold.run' }))
    await waitFor(() => {
      expect(within(section).getByRole('alert').textContent).toContain('a target directory is required')
    })
  })

  it('requires the package name and directory before Generate can run', async () => {
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} />)

    const button = screen.getByRole('button', { name: 'panel.scaffold.run' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    expect(button.disabled, 'a directory is still missing').toBe(true)

    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
    expect(button.disabled).toBe(false)
  })

  it('validates the required fields itself and associates the error with the input', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: true,
      result: { ok: true, directory: '/tmp/todo-panel', output: 'created' },
    }))
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    const name = screen.getByLabelText('panel.scaffold.name')
    const form = name.closest('form') as HTMLFormElement
    // Enter in a field, or a synthetic submit, can bypass the disabled button.
    fireEvent.submit(form)
    expect(scaffold).not.toHaveBeenCalled()
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(name.getAttribute('aria-describedby')).toBeTruthy()
    expect(screen.getByText('panel.scaffold.error.name')).not.toBeNull()

    fireEvent.change(name, { target: { value: '@acme/todo-panel' } })
    fireEvent.submit(form)
    expect(scaffold).not.toHaveBeenCalled()
    expect(screen.getByText('panel.scaffold.error.directory')).not.toBeNull()
    expect(screen.queryByText('panel.scaffold.error.name')).toBeNull()
  })

  it('validates the optional display title before asking the Host', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: true,
      result: { ok: true, directory: '/tmp/todo-panel', output: 'created' },
    }))
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    const name = screen.getByLabelText('panel.scaffold.name')
    const directory = screen.getByLabelText('panel.scaffold.directory')
    const title = screen.getByLabelText('panel.scaffold.title') as HTMLInputElement
    const form = name.closest('form') as HTMLFormElement
    fireEvent.change(name, { target: { value: '@acme/todo-panel' } })
    fireEvent.change(directory, { target: { value: '~/dsh-plugins/todo-panel' } })

    // 121 characters: over the limit the Host also enforces.
    fireEvent.change(title, { target: { value: 'x'.repeat(121) } })
    fireEvent.submit(form)
    expect(scaffold).not.toHaveBeenCalled()
    expect(title.getAttribute('aria-invalid')).toBe('true')
    expect(title.getAttribute('aria-describedby')).toBeTruthy()
    expect(screen.getByText('panel.scaffold.error.title-invalid')).not.toBeNull()

    // A control character cannot be typed into a single-line input but can arrive by
    // paste or a synthetic change event.
    fireEvent.change(title, { target: { value: 'Bad\u0007Title' } })
    fireEvent.submit(form)
    expect(scaffold).not.toHaveBeenCalled()
    expect(screen.getByText('panel.scaffold.error.title-invalid')).not.toBeNull()

    fireEvent.change(title, { target: { value: 'Todo Panel' } })
    fireEvent.submit(form)
    await waitFor(() => expect(scaffold).toHaveBeenCalledWith({
      name: '@acme/todo-panel',
      directory: '~/dsh-plugins/todo-panel',
      title: 'Todo Panel',
      template: 'full',
    }))
  })

  it('localizes a Host refusal code instead of showing the English fallback', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: true,
      result: {
        ok: false,
        code: 'directory-not-allowed',
        directory: '/Users/someone/.dsh/profiles/web/evil',
        output: 'target directory is outside the allowed roots',
      },
    }))
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/.dsh/profiles/web/evil' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    const alert = await within(section).findByRole('alert')
    expect(alert.textContent).toContain('panel.scaffold.failed')
    expect(alert.textContent).toContain('panel.scaffold.error.directory-not-allowed')
    expect(alert.textContent).not.toContain('outside the allowed roots')
  })

  it('localizes a template-invalid refusal instead of showing the raw generator output', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: true,
      result: {
        ok: false,
        code: 'template-invalid',
        directory: '/tmp/todo-panel',
        output: 'unknown template: deploy',
      },
    }))
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    const alert = await within(section).findByRole('alert')
    expect(alert.textContent).toContain('panel.scaffold.failed')
    expect(alert.textContent).toContain('panel.scaffold.error.template-invalid')
    expect(alert.textContent).not.toContain('unknown template: deploy')
  })

  it('localizes template-invalid when the Host returns it as a Remote error envelope', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: false,
      code: 'template-invalid',
      error: 'raw remote diagnostic that must stay out of the UI',
    }))
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    const alert = await within(section).findByRole('alert')
    expect(alert.textContent).toContain('panel.scaffold.failed')
    expect(alert.textContent).toContain('panel.scaffold.error.template-invalid')
    expect(alert.textContent).not.toContain('raw remote diagnostic')
  })

  it('makes the generator output focusable for keyboard scrolling', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: true,
      result: { ok: true, directory: '/tmp/todo-panel', output: 'created 42 files' },
    }))
    const view = render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)
    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))

    const pre = await waitFor(() => {
      const node = view.container.querySelector('pre')
      expect(node).not.toBeNull()
      return node as HTMLPreElement
    })
    expect(pre.tabIndex).toBe(0)
    expect(pre.getAttribute('aria-label')).toBe('panel.scaffold.output')
  })

  it('announces a finished generation inside the generator step', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
      ok: true,
      result: { ok: true, directory: '/tmp/todo-panel', output: 'created 42 files' },
    }))
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    const status = await within(section).findByRole('status')
    expect(status.textContent).toContain('/tmp/todo-panel')
  })
})

  it('lets the reader inspect another plugin installed beside this one', async () => {
    const inspect = vi.fn(async (_target?: string): Promise<ContractOutcome> => report())
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspect}
        listInstalled={async () => ({
          root: '/tmp/node_modules',
          canScaffold: true,
          plugins: [
            { name: '@a/one', version: '1.0.0', client: true },
            { name: '@a/two', version: '2.0.0', client: true },
          ],
        })}
      />,
    )

    const select = await screen.findByRole('combobox')
    fireEvent.change(select, { target: { value: '@a/two' } })

    await waitFor(() => expect(inspect).toHaveBeenCalledWith('@a/two'))
  })

describe('scaffold capability', () => {
  // D4: a restored/keepMounted tab can render before the Remote namespace mounts. The
  // first `listInstalled` then has no answer; that must not be read as "no generator",
  // because the panel only ever asks once and step 05 would disappear for good.
  it('keeps the generator step while the installed list has no answer yet', async () => {
    let calls = 0
    const listInstalled = vi.fn(async () => {
      calls += 1
      return calls === 1 ? null : { root: '/tmp/node_modules', plugins: [], canScaffold: true }
    })
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        listInstalled={listInstalled}
        retryDelaysMs={[0]}
      />,
    )

    await waitFor(() => expect(listInstalled).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('region', { name: 'panel.step.scaffold.title' })).not.toBeNull()
  })

  it('hides the generator step only after the Host really answers', async () => {
    let calls = 0
    const listInstalled = vi.fn(async () => {
      calls += 1
      return calls === 1 ? null : { root: '/tmp/node_modules', plugins: [], canScaffold: false }
    })
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        listInstalled={listInstalled}
        retryDelaysMs={[0]}
      />,
    )

    await waitFor(() => expect(listInstalled).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'panel.step.scaffold.title' })).toBeNull())
  })

  it('hides the generator step in a package that has no generator', async () => {
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        listInstalled={async () => ({ root: '/tmp/node_modules', plugins: [], canScaffold: false })}
      />,
    )
    // The Host reports whether it ships the generator; a generated package does not.
    await waitFor(() => expect(screen.queryByRole('region', { name: 'panel.step.scaffold.title' })).toBeNull())
  })

  it('keeps the generator step when the Host reports one', async () => {
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        listInstalled={async () => ({ root: '/tmp/node_modules', plugins: [], canScaffold: true })}
      />,
    )
    expect(screen.getByRole('region', { name: 'panel.step.scaffold.title' })).not.toBeNull()
  })
})

describe('one-click install', () => {
  it('offers the five templates as labelled radio cards and sends the chosen template', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => scaffolded())
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)

    // A real radio group driven by PLUGIN_TEMPLATES with an accessible legend.
    const group = screen.getByRole('group', { name: 'panel.scaffold.template.legend' })
    const radios = [...group.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios).toHaveLength(5)
    expect(radios.map((radio) => radio.value)).toEqual([...PLUGIN_TEMPLATES])
    expect(group.querySelector('input[type="checkbox"]')).toBeNull()

    // One card per template, in the shared order; each carries its title and one-line description.
    const cards = [...group.querySelectorAll<HTMLElement>('[data-template]')]
    expect(cards).toHaveLength(5)
    expect(cards.map((card) => card.getAttribute('data-template'))).toEqual([...PLUGIN_TEMPLATES])
    for (const key of ['full', 'hostOnly', 'command', 'tool', 'panel']) {
      expect(within(group).getByText(`panel.scaffold.template.${key}`)).not.toBeNull()
      expect(within(group).getByText(`panel.scaffold.template.${key}.desc`)).not.toBeNull()
    }

    const full = within(group).getByRole('radio', { name: /panel\.scaffold\.template\.full/u }) as HTMLInputElement
    const hostOnly = within(group).getByRole('radio', { name: /panel\.scaffold\.template\.hostOnly/u }) as HTMLInputElement
    const command = within(group).getByRole('radio', { name: /panel\.scaffold\.template\.command/u }) as HTMLInputElement
    const tool = within(group).getByRole('radio', { name: /panel\.scaffold\.template\.tool/u }) as HTMLInputElement
    const panel = within(group).getByRole('radio', { name: /panel\.scaffold\.template\.panel/u }) as HTMLInputElement

    // Full is the default; all five share one generated group name.
    expect(full.checked).toBe(true)
    expect([hostOnly.checked, command.checked, tool.checked, panel.checked]).toEqual([false, false, false, false])
    expect(full.name).not.toBe('')
    for (const radio of radios) expect(radio.name).toBe(full.name)
    expect(cards[0]?.getAttribute('data-selected')).toBe('true')
    expect(cards[1]?.getAttribute('data-selected')).toBe('false')

    fireEvent.click(hostOnly)
    expect(hostOnly.checked).toBe(true)
    expect(full.checked).toBe(false)
    expect(cards[1]?.getAttribute('data-selected')).toBe('true')
    expect(cards[0]?.getAttribute('data-selected')).toBe('false')

    await fillAndGenerate()
    expect(scaffold).toHaveBeenCalledWith({
      name: '@acme/todo-panel',
      directory: '~/dsh-plugins/todo-panel',
      template: 'host-only',
    })
    // The panel sends `template`; the legacy `hostOnly` flag stays off the wire.
    expect(scaffold.mock.calls[0]?.[0]).not.toHaveProperty('hostOnly')
  })

  it('sends the command and tool templates in the scaffold request', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => scaffolded())
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)
    const group = screen.getByRole('group', { name: 'panel.scaffold.template.legend' })

    fireEvent.change(screen.getByLabelText('panel.scaffold.name'), { target: { value: '@acme/todo-panel' } })
    fireEvent.change(screen.getByLabelText('panel.scaffold.directory'), { target: { value: '~/dsh-plugins/todo-panel' } })

    fireEvent.click(within(group).getByRole('radio', { name: /panel\.scaffold\.template\.command/u }))
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))
    await waitFor(() => expect(scaffold).toHaveBeenCalledWith({
      name: '@acme/todo-panel',
      directory: '~/dsh-plugins/todo-panel',
      template: 'command',
    }))
    // Let the first run settle and re-enable Generate before selecting the next template.
    await screen.findByText('/tmp/todo-panel')
    await waitFor(() => expect((screen.getByRole('button', { name: 'panel.scaffold.run' }) as HTMLButtonElement).disabled).toBe(false))

    fireEvent.click(within(group).getByRole('radio', { name: /panel\.scaffold\.template\.tool/u }))
    fireEvent.click(screen.getByRole('button', { name: 'panel.scaffold.run' }))
    await waitFor(() => expect(scaffold).toHaveBeenCalledWith({
      name: '@acme/todo-panel',
      directory: '~/dsh-plugins/todo-panel',
      template: 'tool',
    }))
    expect(scaffold).toHaveBeenCalledTimes(2)
  })

  it('sends the panel template in the scaffold request', async () => {
    const scaffold = vi.fn(async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => scaffolded())
    render(<Panel t={t} describe={async () => ok()} watch={never} inspect={inspectOk} scaffold={scaffold} />)
    const group = screen.getByRole('group', { name: 'panel.scaffold.template.legend' })
    const panel = within(group).getByRole('radio', { name: /panel\.scaffold\.template\.panel/u }) as HTMLInputElement
    expect(within(group).getByText('panel.scaffold.template.panel.desc')).not.toBeNull()

    fireEvent.click(panel)
    expect(panel.checked).toBe(true)
    const card = group.querySelector('[data-template="panel"]')
    expect(card?.getAttribute('data-selected')).toBe('true')

    await fillAndGenerate()
    expect(scaffold).toHaveBeenCalledWith({
      name: '@acme/todo-panel',
      directory: '~/dsh-plugins/todo-panel',
      template: 'panel',
    })
    // The panel sends `template`; the legacy `hostOnly` flag stays off the wire.
    expect(scaffold.mock.calls[0]?.[0]).not.toHaveProperty('hostOnly')
  })

  it('installs the generated directory with live per-stage progress and reports success', async () => {
    const install = scriptedInstall(installSuccess({ restartRequired: true }))
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    // The stream is opened for the directory the generator reported, with a live signal.
    await waitFor(() => expect(install).toHaveBeenCalledTimes(1))
    expect(install.mock.calls[0]?.[0]).toEqual({ directory: '/tmp/todo-panel' })
    expect(install.mock.calls[0]?.[1]).toBeInstanceOf(AbortSignal)
    expect((install.mock.calls[0]?.[1] as AbortSignal).aborted).toBe(false)

    // One row per pipeline stage, in wire order, each with a visible status word.
    const rows = [...section.querySelectorAll('li[data-stage]')]
    expect(rows.map((row) => row.getAttribute('data-stage'))).toEqual(['deps', 'build', 'register', 'verify'])
    expect(rows.map((row) => row.getAttribute('data-state'))).toEqual(['ok', 'ok', 'ok', 'ok'])
    for (const row of rows) expect(within(row as HTMLElement).getByText('panel.install.stage.status.ok')).not.toBeNull()
    expect(within(section).getByText('panel.install.stage.deps')).not.toBeNull()
    expect(within(section).getByText('panel.install.stage.build')).not.toBeNull()
    expect(within(section).getByText('panel.install.stage.register')).not.toBeNull()
    expect(within(section).getByText('panel.install.stage.verify')).not.toBeNull()

    // Success line names the installed plugin and carries the restart hint, announced
    // politely and no longer busy once the stream has settled.
    const success = await within(section).findByText(containing('panel.install.success @acme/todo-panel'))
    expect(success.textContent).toContain('panel.install.restartHint')
    expect(success.closest('[role="status"]')?.getAttribute('aria-live')).toBe('polite')
    expect(success.closest('[role="status"]')?.getAttribute('aria-busy')).toBe('false')

    // Installing is finished: the primary button is disabled and says "installed".
    const installed = within(section).getByRole('button', { name: 'panel.install.installed' }) as HTMLButtonElement
    expect(installed.disabled).toBe(true)
    // Focus follows the run: the install button is disabled, so the status line takes
    // focus once the stream settles instead of focus falling back to the document body.
    await waitFor(() => expect(document.activeElement).toBe(success))
  })

  it('localizes a failed install, trims the output tail, and lets the reader retry', async () => {
    // Ten lines: the head noise must be trimmed, the last failure line must survive.
    const lines = Array.from({ length: 10 }, (_, index) => `line-${index + 1}`)
    lines[0] = 'first-noise'
    lines[9] = 'last-failure'
    const install = scriptedInstall(
      installFailure('already-installed', 'plugin already installed in this profile', lines.join('\n')),
      installSuccess(),
    )
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    const alert = await within(section).findByRole('alert')
    // The stable code is localized as the headline; the Host's own message is not
    // swallowed by the short translation but stays as a secondary line underneath.
    const [headline, detail] = [...alert.querySelectorAll('p')]
    expect(headline?.textContent).toContain('panel.install.failed')
    expect(headline?.textContent).toContain('panel.install.error.already-installed')
    expect(detail?.textContent).toBe('panel.install.hostMessage plugin already installed in this profile')
    expect(section.querySelector('li[data-stage="deps"]')?.getAttribute('data-state')).toBe('failed')
    expect(section.querySelector('li[data-stage="build"]')?.getAttribute('data-state')).toBe('pending')
    // Output tail in a focusable <pre>: head noise dropped, last failure line kept.
    const output = section.querySelector('pre[aria-label="panel.install.output"]')
    expect(output?.textContent).toContain('last-failure')
    expect(output?.getAttribute('tabindex')).toBe('0')
    expect(section.textContent).not.toContain('first-noise')

    // Retry is offered and enabled; the second round succeeds and clears the old failure.
    const retry = within(section).getByRole('button', { name: 'panel.install.retry' }) as HTMLButtonElement
    expect(retry.disabled).toBe(false)
    // The Stop button unmounted; focus continues on the usable Retry button.
    await waitFor(() => expect(document.activeElement).toBe(retry))
    fireEvent.click(retry)

    const success = await within(section).findByText(containing('panel.install.success @acme/todo-panel'))
    expect(success.textContent).not.toContain('panel.install.restartHint')
    expect(install).toHaveBeenCalledTimes(2)
    expect([...section.querySelectorAll('li[data-stage]')].map((row) => row.getAttribute('data-state')))
      .toEqual(['ok', 'ok', 'ok', 'ok'])
    expect(within(section).queryByRole('alert')).toBeNull()
    expect(section.querySelector('pre[aria-label="panel.install.output"]')).toBeNull()
  })

  it('retries against the canonical directory the Host returned in done', async () => {
    // The Host may report a canonical path that differs from the scaffold path (macOS
    // /var → /private/var, symlinks, ~ expansion); a retry should use that stable path.
    const install = scriptedInstall(
      [
        { kind: 'stage', stage: 'deps', status: 'start' },
        { kind: 'stage', stage: 'deps', status: 'failed', detail: 'pnpm install failed', output: 'boom' },
        { kind: 'done', ok: false, name: '@acme/todo-panel', directory: '/private/tmp/todo-panel', code: 'deps-failed', message: 'Dependency installation failed' },
      ],
      installSuccess({ directory: '/private/tmp/todo-panel' }),
    )
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()
    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    await within(section).findByText(containing('panel.install.error.deps-failed'))
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.retry' }))

    const success = await within(section).findByText(containing('panel.install.success @acme/todo-panel'))
    // The returned canonical directory also replaces the raw path in the success line's
    // fallback slot only when the name is absent; here the name is present.
    expect(success).not.toBeNull()
    expect(install.mock.calls[0]?.[0]).toEqual({ directory: '/tmp/todo-panel' })
    expect(install.mock.calls[1]?.[0]).toEqual({ directory: '/private/tmp/todo-panel' })
  })

  it('stops a running install by aborting its signal and retries cleanly', async () => {
    let captured: AbortSignal | undefined
    let calls = 0
    const install = vi.fn((_request: InstallRequest, signal: AbortSignal): AsyncIterable<InstallEvent> => {
      calls += 1
      if (calls > 1) {
        return (async function * (): AsyncIterable<InstallEvent> { yield * installSuccess() })()
      }
      captured = signal
      return (async function * (): AsyncIterable<InstallEvent> {
        yield { kind: 'stage', stage: 'deps', status: 'start' }
        await new Promise<void>((resolve) => {
          if (signal.aborted) { resolve(); return }
          signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
        // Host-style shutdown: an abort ends with a `cancelled` done event and closes.
        yield { kind: 'done', ok: false, name: '', directory: '/tmp/todo-panel', code: 'cancelled', message: 'install cancelled' }
      })()
    })
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()

    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))
    await waitFor(() => expect(captured).toBeDefined())

    // While deps is running the reader sees it, and both actions are locked.
    const running = await within(section).findByText(containing('panel.install.running · panel.install.stage.deps'))
    expect(running.closest('[role="status"]')?.getAttribute('aria-busy')).toBe('true')
    expect(section.querySelector('li[data-stage="deps"]')?.getAttribute('data-state')).toBe('running')
    expect(section.querySelector('li[data-stage="build"]')?.getAttribute('data-state')).toBe('pending')
    const generate = within(section).getByRole('button', { name: 'panel.scaffold.run' }) as HTMLButtonElement
    expect(generate.disabled).toBe(true)
    const busyInstall = within(section).getByRole('button', { name: 'panel.install.running' }) as HTMLButtonElement
    expect(busyInstall.disabled).toBe(true)
    const cancel = within(section).getByRole('button', { name: 'panel.install.cancel' }) as HTMLButtonElement
    expect(cancel.disabled).toBe(false)
    // Starting disabled the install button; keyboard focus moved to Stop, not to the body.
    await waitFor(() => expect(document.activeElement).toBe(cancel))

    fireEvent.click(cancel)
    await waitFor(() => expect(captured?.aborted).toBe(true))

    // A stop is not an error: it announces the cancelled state and leaves no alert.
    const stopped = await within(section).findByText(containing('panel.install.cancelled'))
    expect(stopped.closest('[role="status"]')?.getAttribute('aria-busy')).toBe('false')
    expect(within(section).queryByRole('alert')).toBeNull()
    // The interrupted stage no longer claims to be running.
    expect(section.querySelector('li[data-stage="deps"]')?.getAttribute('data-state')).toBe('pending')
    expect(section.querySelector('li[data-stage="build"]')?.getAttribute('data-state')).toBe('pending')

    // Retry opens a fresh run and completes it.
    const retry = within(section).getByRole('button', { name: 'panel.install.retry' }) as HTMLButtonElement
    expect(retry.disabled).toBe(false)
    expect(generate.disabled).toBe(false)
    // The Stop button unmounted; focus continues on the usable Retry button.
    await waitFor(() => expect(document.activeElement).toBe(retry))
    fireEvent.click(retry)
    await within(section).findByText(containing('panel.install.success @acme/todo-panel'))
    expect(install).toHaveBeenCalledTimes(2)
    expect([...section.querySelectorAll('li[data-stage]')].map((row) => row.getAttribute('data-state')))
      .toEqual(['ok', 'ok', 'ok', 'ok'])
  })

  it('aborts an in-flight install when the panel unmounts', async () => {
    let captured: AbortSignal | undefined
    const install = vi.fn((_request: InstallRequest, signal: AbortSignal): AsyncIterable<InstallEvent> => {
      captured = signal
      return (async function * (): AsyncIterable<InstallEvent> {
        yield { kind: 'stage', stage: 'deps', status: 'start' }
        await new Promise<void>((resolve) => {
          if (signal.aborted) { resolve(); return }
          signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
      })()
    })
    const view = render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()
    fireEvent.click(screen.getByRole('button', { name: 'panel.install.run' }))
    await waitFor(() => expect(captured).toBeDefined())
    expect(captured?.aborted).toBe(false)

    view.unmount()
    expect(captured?.aborted).toBe(true)
  })

  it('shows a preflight refusal that arrives without stage events', async () => {
    const install = scriptedInstall([
      { kind: 'done', ok: false, name: '', directory: '/tmp/todo-panel', code: 'not-generated', message: 'no readable package.json' },
    ])
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()
    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    const alert = await within(section).findByRole('alert')
    const [headline, detail] = [...alert.querySelectorAll('p')]
    expect(headline?.textContent).toContain('panel.install.failed')
    expect(headline?.textContent).toContain('panel.install.error.not-generated')
    // A preflight refusal still carries the Host's readable explanation underneath.
    expect(detail?.textContent).toBe('panel.install.hostMessage no readable package.json')
    // No stage ran, so no row may look like it passed or is still in flight.
    for (const stage of ['deps', 'build', 'register', 'verify']) {
      expect(section.querySelector(`li[data-stage="${stage}"]`)?.getAttribute('data-state'), stage).toBe('pending')
    }
    expect(within(section).getByRole('button', { name: 'panel.install.retry' })).not.toBeNull()
  })

  it('keeps a detailed Host diagnostic as a secondary line under the localized error', async () => {
    const hostMessage = 'Verification failed: bundle @acme/todo-panel is installed but not enabled'
    const install = scriptedInstall([
      { kind: 'stage', stage: 'register', status: 'start' },
      { kind: 'stage', stage: 'register', status: 'ok' },
      { kind: 'stage', stage: 'verify', status: 'start' },
      { kind: 'stage', stage: 'verify', status: 'failed', detail: 'bundle not enabled', output: 'verify output tail' },
      { kind: 'done', ok: false, name: '@acme/todo-panel', directory: '/tmp/todo-panel', code: 'verify-failed', message: hostMessage },
    ])
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()
    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    const alert = await within(section).findByRole('alert')
    const lines = [...alert.querySelectorAll('p')]
    expect(lines).toHaveLength(2)
    expect(lines[0]?.textContent).toContain('panel.install.error.verify-failed')
    expect(lines[1]?.textContent).toContain('panel.install.hostMessage')
    expect(lines[1]?.textContent).toContain(hostMessage)
    // The failed verify row and the output tail still back the explanation up.
    expect(section.querySelector('li[data-stage="verify"]')?.getAttribute('data-state')).toBe('failed')
    expect(section.querySelector('pre[aria-label="panel.install.output"]')?.textContent).toContain('verify output tail')
  })

  it('reports a malformed Host event as a localized bad-response', async () => {
    const face = {
      install: async function * (): AsyncIterable<unknown> {
        yield { kind: 'done', ok: true, name: 42, directory: '/tmp/todo-panel', message: 'ok' }
      },
    } as unknown as StarterFace
    const install = (request: InstallRequest, signal: AbortSignal): AsyncIterable<InstallEvent> => callInstall(face, request, signal)
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()
    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    const alert = await within(section).findByRole('alert')
    // The codec rejection surfaces as bad-response, not as the generic local-error.
    expect(alert.textContent).toContain('panel.install.failed')
    expect(alert.textContent).toContain('panel.install.error.bad-response')
    expect(alert.textContent).not.toContain('panel.install.error.local-error')
    // Nothing from the malformed event was accepted; retry is offered.
    expect(section.querySelector('li[data-stage="deps"]')?.getAttribute('data-state')).toBe('pending')
    expect(within(section).getByRole('button', { name: 'panel.install.retry' })).not.toBeNull()
  })

  it('localizes a transport failure from the install stream', async () => {
    const install = vi.fn((_request: InstallRequest, _signal: AbortSignal): AsyncIterable<InstallEvent> => (
      async function * (): AsyncIterable<InstallEvent> {
        throw Object.assign(new Error('the starter Remote is not mounted'), { code: 'no-remote' })
      }
    )())
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()
    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    const alert = await within(section).findByRole('alert')
    // A transport failure has no Host `done.message`: localized line only, no secondary.
    expect(alert.querySelectorAll('p')).toHaveLength(1)
    expect(alert.textContent).toContain('panel.install.error.no-remote')
    expect(alert.textContent).not.toContain('not mounted')
    expect(within(section).getByRole('button', { name: 'panel.install.retry' })).not.toBeNull()
  })

  it('falls back to the Host message for an unknown install failure code', async () => {
    const install = scriptedInstall(installFailure('quota-exceeded', 'the Host explains this future failure'))
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
        install={install}
      />,
    )
    await fillAndGenerate()
    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    const alert = await within(section).findByRole('alert')
    // With no localized code the Host message is the primary line, never repeated as
    // a secondary one.
    expect(alert.querySelectorAll('p')).toHaveLength(1)
    expect(alert.textContent).toContain('panel.install.failed')
    expect(alert.textContent).toContain('the Host explains this future failure')
    expect(alert.textContent).not.toContain('panel.install.hostMessage')
  })

  it('degrades to a localized error when no installer is wired', async () => {
    // No `install` prop: an older host must still render the step and fail safely.
    render(
      <Panel
        t={t}
        describe={async () => ok()}
        watch={never}
        inspect={inspectOk}
        scaffold={async () => scaffolded()}
      />,
    )
    await fillAndGenerate()
    const section = screen.getByRole('region', { name: 'panel.step.scaffold.title' })
    fireEvent.click(within(section).getByRole('button', { name: 'panel.install.run' }))

    const alert = await within(section).findByRole('alert')
    // The stub carries no Host message, so only the localized line is shown.
    expect(alert.querySelectorAll('p')).toHaveLength(1)
    expect(alert.textContent).toContain('panel.install.failed')
    expect(alert.textContent).toContain('panel.install.error.local-error')
    expect(alert.textContent).not.toContain('the installer is not wired')
  })
})

describe('install wire contract', () => {
  const descriptor = STARTER_CONTRIBUTION.descriptors.find((entry) => entry.method === 'install')

  it('declares install as a cancellable stream with a strict request codec', () => {
    expect(descriptor).toBeDefined()
    expect(descriptor?.mode).toBe('stream')
    // Imported constant, not a bare literal: the scaffold rewrites STARTER_NAMESPACE
    // in generated packages, so a literal would make their copy of this test fail.
    expect(descriptor?.namespace).toBe(STARTER_NAMESPACE)
    expect(descriptor?.cancellation?.parameter).toBe('signal')
    expect(descriptor?.parameters).toHaveLength(1)
    expect(descriptor?.parameters[0]?.name).toBe('request')

    const request = descriptor?.parameters[0]?.codec.create()
    expect(request?.parse({ directory: '/tmp/todo-panel' })).toEqual({ directory: '/tmp/todo-panel' })
    // The directory is the whole request: no default, no coercion.
    expect(() => request?.parse(undefined)).toThrow(/must be an object/u)
    expect(() => request?.parse({})).toThrow(/directory must be a string/u)
    expect(() => request?.parse({ directory: 7 })).toThrow(/directory must be a string/u)
  })

  it('parses both stage and done events and rejects malformed ones', () => {
    const codec = descriptor?.result.create()
    expect(codec?.parse({ kind: 'stage', stage: 'deps', status: 'start' }))
      .toEqual({ kind: 'stage', stage: 'deps', status: 'start' })
    expect(codec?.parse({ kind: 'stage', stage: 'build', status: 'failed', detail: 'exit 1', output: 'tail' }))
      .toEqual({ kind: 'stage', stage: 'build', status: 'failed', detail: 'exit 1', output: 'tail' })
    expect(codec?.parse({ kind: 'done', ok: true, name: '@acme/todo-panel', directory: '/tmp/todo-panel', message: 'ok', restartRequired: true }))
      .toEqual({ kind: 'done', ok: true, name: '@acme/todo-panel', directory: '/tmp/todo-panel', message: 'ok', restartRequired: true })

    // Only the four pipeline stages and the three statuses cross the wire.
    expect(() => codec?.parse({ kind: 'stage', stage: 'deploy', status: 'start' })).toThrow(/stage must be one of/u)
    expect(() => codec?.parse({ kind: 'stage', stage: 'deps', status: 'skipped' })).toThrow(/status must be start, ok or failed/u)
    // Booleans are strict: a truthy string is a broken Host, not "true".
    expect(() => codec?.parse({ kind: 'done', ok: 'yes', name: '', directory: '', message: '' })).toThrow(/ok must be a boolean/u)
    expect(() => codec?.parse({ kind: 'done', ok: true, name: '', directory: '', message: '', restartRequired: 1 })).toThrow(/restartRequired must be a boolean/u)
    expect(() => codec?.parse({ kind: 'stage', stage: 'deps', status: 'start', detail: 5 })).toThrow(/detail must be a string/u)
    expect(() => codec?.parse({ kind: 'other' })).toThrow(/kind must be stage or done/u)
    expect(() => codec?.parse(null)).toThrow(/must be an object/u)
  })

  it('throws no-remote from callInstall when the namespace is absent', async () => {
    const collect = async (): Promise<InstallEvent[]> => {
      const items: InstallEvent[] = []
      for await (const item of callInstall(null, { directory: '/tmp/todo-panel' }, new AbortController().signal)) items.push(item)
      return items
    }
    await expect(collect()).rejects.toBeInstanceOf(StarterCallError)
    await expect(collect()).rejects.toMatchObject({ code: 'no-remote' })
  })

  it('passes the request and signal through and yields decoded events', async () => {
    const seen: { request?: InstallRequest; signal?: AbortSignal } = {}
    const face = {
      install: async function * (request: InstallRequest, signal?: AbortSignal): AsyncIterable<unknown> {
        seen.request = request
        seen.signal = signal
        yield { kind: 'stage', stage: 'deps', status: 'start' }
        yield { kind: 'done', ok: true, name: '@acme/todo-panel', directory: '/tmp/todo-panel', message: 'ok' }
      },
    } as unknown as StarterFace
    const controller = new AbortController()
    const items: InstallEvent[] = []
    for await (const item of callInstall(face, { directory: '/tmp/todo-panel' }, controller.signal)) items.push(item)

    expect(seen.request).toEqual({ directory: '/tmp/todo-panel' })
    expect(seen.signal).toBe(controller.signal)
    expect(items.map((item) => item.kind)).toEqual(['stage', 'done'])
  })

  it('reports a malformed stream item as bad-response instead of handing it to the panel', async () => {
    const face = {
      install: async function * (): AsyncIterable<unknown> {
        yield { kind: 'stage', stage: 'deps', status: 'start' }
        yield { kind: 'done', ok: true, name: 42, directory: '/tmp/todo-panel', message: 'ok' }
      },
    } as unknown as StarterFace
    const collect = async (): Promise<InstallEvent[]> => {
      const items: InstallEvent[] = []
      for await (const item of callInstall(face, { directory: '/tmp/todo-panel' }, new AbortController().signal)) items.push(item)
      return items
    }
    // The codec's TypeError is wrapped in the stable code the panel localizes, while
    // the diagnostic still says which field was wrong.
    const failure = await collect().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(StarterCallError)
    expect((failure as StarterCallError).code).toBe('bad-response')
    expect((failure as Error).message).toContain('name must be a string')
  })

  it('reports a malformed install request as bad-response', async () => {
    const face = {
      install: async function * (): AsyncIterable<unknown> {},
    } as unknown as StarterFace
    const collect = async (): Promise<InstallEvent[]> => {
      const items: InstallEvent[] = []
      for await (const item of callInstall(face, { directory: 7 } as unknown as InstallRequest, new AbortController().signal)) items.push(item)
      return items
    }
    const failure = await collect().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(StarterCallError)
    expect((failure as StarterCallError).code).toBe('bad-response')
    expect((failure as Error).message).toContain('directory must be a string')
  })
})

describe('scaffold wire contract', () => {
  const descriptor = STARTER_CONTRIBUTION.descriptors.find((entry) => entry.method === 'scaffold')

  it('accepts every PLUGIN_TEMPLATES value and keeps the legacy hostOnly flag', () => {
    const request = descriptor?.parameters[0]?.codec.create()
    for (const template of PLUGIN_TEMPLATES) {
      expect(request?.parse({ name: '@acme/x', directory: '/tmp/x', template }))
        .toEqual({ name: '@acme/x', directory: '/tmp/x', template })
    }
    // Older callers may still send the flag; it survives the codec so the Host can
    // treat it as the `host-only` fallback when `template` is absent.
    expect(request?.parse({ name: '@acme/x', directory: '/tmp/x', hostOnly: true }))
      .toEqual({ name: '@acme/x', directory: '/tmp/x', hostOnly: true })
    expect(request?.parse({ name: '@acme/x', directory: '/tmp/x', template: 'full', hostOnly: true }))
      .toEqual({ name: '@acme/x', directory: '/tmp/x', template: 'full', hostOnly: true })
  })

  it('rejects a template outside PLUGIN_TEMPLATES instead of forwarding it', () => {
    const request = descriptor?.parameters[0]?.codec.create()
    expect(() => request?.parse({ name: '@acme/x', directory: '/tmp/x', template: 'deploy' }))
      .toThrow(/template must be one of full, host-only, command, tool, panel/u)
    expect(() => request?.parse({ name: '@acme/x', directory: '/tmp/x', template: 7 }))
      .toThrow(/template must be one of full, host-only, command, tool, panel/u)
  })
})
