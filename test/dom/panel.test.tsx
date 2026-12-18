import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Panel } from '../../src/client/panel'
import type { ContractOutcome, DescribeOutcome, ScaffoldOutcome } from '../../src/client/remote'
import type { Diagnostics, ScaffoldRequest, WatchTick } from '../../src/shared'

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
      hostOnly: false,
    }))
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
      hostOnly: false,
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
