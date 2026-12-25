/**
 * The panel: proof that both halves of a plugin are wired, plus the steps that turn
 * this template into someone else's plugin.
 *
 * Why it is shaped this way: the first thing a plugin author sees after installing the
 * starter is this panel, so it has to answer "what is this" before it demonstrates
 * anything. Each section is therefore a numbered step with one job — verify the unary
 * call, run the cancellable stream, check the installed contract, hand over the
 * commands, then generate a renamed plugin and install it into DSH with one click —
 * and the reference material (Node, platform, uptime, workspace) sits inside step 1
 * where it plays the part of evidence, not of a diagnostics dump.
 *
 * Kept free of platform services so the DOM test can render it with stub `describe`,
 * `watch`, `scaffold` and `install` props: everything platform-shaped lives in
 * `index.tsx`.
 *
 * Three behaviours are pinned by `test/dom`:
 * - a missing Remote is a transient state, not an error: `describe` is retried on a
 *   short backoff before `no-remote` is shown;
 * - the probe phase lives in a live region, so "done"/"cancelled" are announced while
 *   the running chatter is held back by `aria-busy`;
 * - a failure is reported next to the call that failed, once.
 */
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type JSX } from 'react'
import styles from './panel.module.css'
import type { ContractOutcome, DescribeOutcome, ScaffoldOutcome } from './remote'
import type { ContractFinding, ContractReport, Diagnostics, InstallEvent, InstallRequest, InstallStage, InstalledList, InstalledPlugin, PluginTemplate, ScaffoldRequest, WatchRequest, WatchTick } from '../shared'
import { INSTALL_STAGES, PLUGIN_TEMPLATES, TITLE_MAX, titleHasControl } from '../shared'

/** Resolve a CSS-module class name, falling back to the literal key. */
const C = (key: string): string => styles[key] ?? key

/**
 * Backoffs used while the Remote namespace is still mounting. A tab restored by
 * `keepMounted` or by a session can render before the Host-for-Client contribution is
 * mounted, and that gap is not a failure the user can act on.
 */
const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [250, 750]

/** How much generator output the panel keeps; the full log belongs in a terminal. */
const OUTPUT_TAIL_LINES = 8

/**
 * Failure codes this panel can explain itself. Anything else — a Host business
 * refusal — carries its own diagnostic text, which is shown as-is.
 */
const FAILURE_KEYS: Record<string, string> = {
  'no-remote': 'panel.error.noRemote',
  'bad-response': 'panel.error.badResponse',
  'local-error': 'panel.error.local',
}

/**
 * Host refusals that carry a stable code: the panel explains them in its own language
 * instead of showing the English fallback the Host puts in `output`.
 */
const SCAFFOLD_ERROR_KEYS: Record<string, string> = {
  'name-invalid': 'panel.scaffold.error.name-invalid',
  'directory-not-allowed': 'panel.scaffold.error.directory-not-allowed',
  'title-invalid': 'panel.scaffold.error.title-invalid',
  'template-invalid': 'panel.scaffold.error.template-invalid',
}

/**
 * Locale key stem for each template card. Wire ids are kebab-case while the existing
 * dictionary keys use the camelCase `hostOnly` spelling; this one table lets the cards
 * be driven by {@link PLUGIN_TEMPLATES} without one copy-pasted JSX block per template.
 */
const TEMPLATE_LOCALE_KEY: Readonly<Record<PluginTemplate, string>> = {
  full: 'full',
  'host-only': 'hostOnly',
  command: 'command',
  tool: 'tool',
  panel: 'panel',
}

/**
 * Install refusals and failures this panel can explain in the reader's language.
 *
 * The Host always ends the install stream with a `done` event whose `code` names the
 * failure; anything not listed here — a future Host code — falls back to the carried
 * `message`, which the Host writes as a diagnostic. `cancelled` is absent on purpose:
 * the panel renders it as a stopped run, not as an error.
 */
const INSTALL_ERROR_KEYS: Record<string, string> = {
  'directory-not-allowed': 'panel.install.error.directory-not-allowed',
  'not-generated': 'panel.install.error.not-generated',
  'name-invalid': 'panel.install.error.name-invalid',
  'plugin-manager-unavailable': 'panel.install.error.plugin-manager-unavailable',
  'deps-failed': 'panel.install.error.deps-failed',
  'build-failed': 'panel.install.error.build-failed',
  'register-failed': 'panel.install.error.register-failed',
  'already-installed': 'panel.install.error.already-installed',
  'verify-failed': 'panel.install.error.verify-failed',
  'install-failed': 'panel.install.error.install-failed',
  'no-remote': 'panel.install.error.no-remote',
  'bad-response': 'panel.install.error.bad-response',
  'local-error': 'panel.install.error.local-error',
}

/** Where the probe currently stands. */
type Phase = 'idle' | 'running' | 'done' | 'cancelled' | 'failed'

/** One failed call, as the panel renders it. */
interface Failure {
  readonly code: string
  readonly error: string
}

/**
 * One failed install. When `code` is one the panel localizes, `hostMessage` keeps the
 * Host's own `done.message` so detailed diagnostics (manager errors, verification
 * reasons) render as a secondary line instead of being swallowed by the short
 * localized sentence.
 */
interface InstallFailure extends Failure {
  /** The Host's `done.message` when it was non-empty; absent for transport failures. */
  readonly hostMessage?: string
}

/** Where one install attempt currently stands. */
type InstallPhase = 'idle' | 'running' | 'done' | 'failed' | 'cancelled'

/** One stage row: not reached yet, in flight, passed, or failed. */
type StageStatus = 'pending' | 'running' | 'ok' | 'failed'

/**
 * Everything one install attempt shows. Kept in one value so a new attempt resets the
 * stage rows, output and outcome together instead of leaving a previous run's line
 * next to the new one.
 */
interface InstallRun {
  readonly phase: InstallPhase
  /** The generated directory the stream was opened for. */
  readonly directory: string
  /** Stage states keyed by wire stage name; one row per {@link INSTALL_STAGES}. */
  readonly stages: Readonly<Record<InstallStage, StageStatus>>
  /** Raw last output tail from a stage event; rendered through {@link outputTail}. */
  readonly output: string
  /** Coded failure from the terminal `done` (or a stream-level error); null otherwise. */
  readonly failure: InstallFailure | null
  /** npm package name the Host read back; empty until a `done` event arrives. */
  readonly name: string
  /** Whether a successful install needs a DSH restart to take effect. */
  readonly restartRequired: boolean
}

/** Fresh stage rows for a new attempt. */
const EMPTY_STAGES: Readonly<Record<InstallStage, StageStatus>> = {
  deps: 'pending',
  build: 'pending',
  register: 'pending',
  verify: 'pending',
}

/** The state before the reader has asked for any install. */
const IDLE_INSTALL: InstallRun = {
  phase: 'idle',
  directory: '',
  stages: EMPTY_STAGES,
  output: '',
  failure: null,
  name: '',
  restartRequired: false,
}

/** Props handed to the panel by the slot wrapper. */
export interface PanelProps {
  /** Localized strings for this plugin's namespace (the slot's `locale` seat). */
  readonly t: (key: string) => string
  /** Snapshot call, injected by `index.tsx`; never throws. */
  readonly describe: () => Promise<DescribeOutcome>
  /** Stream call, injected by `index.tsx`; throws a coded error when it cannot open. */
  readonly watch: (request: WatchRequest, signal: AbortSignal) => AsyncIterable<WatchTick>
  /** Contract check of the installed package, injected by `index.tsx`; never throws. */
  readonly inspect: (target?: string) => Promise<ContractOutcome>
  /**
   * Sibling plugins offered as inspection targets, injected by `index.tsx`; optional.
   * Resolves to null while the Remote namespace is still mounting: the panel treats
   * that as "no answer yet", not as "this package has no generator".
   */
  readonly listInstalled?: () => Promise<InstalledList | null>
  /** Generator call, injected by `index.tsx`; never throws. Optional for older hosts. */
  readonly scaffold?: (request: ScaffoldRequest) => Promise<ScaffoldOutcome>
  /**
   * Install stream, injected by `index.tsx`; yields stage progress and a terminal
   * `done` event. Optional for older hosts: the default stub fails the run with a
   * localized error instead of taking the pane down.
   */
  readonly install?: (request: InstallRequest, signal: AbortSignal) => AsyncIterable<InstallEvent>
  /**
   * Backoff schedule (milliseconds) for the transient `no-remote` state. Empty means
   * "do not retry"; tests pass `[]` to keep the failure path deterministic.
   */
  readonly retryDelaysMs?: readonly number[]
}

/** Wait for `ms`; used between Remote-availability retries. */
const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

/**
 * Step 3 rows. Deliberately about *this* package: a generated package carries neither
 * the template's generator nor its README section, so a row naming the generator would
 * be a dangling instruction there. Editing these two files is the one next step that is
 * true of both shapes — and naming the half each file belongs to is the cheapest way to
 * teach the two-halves model the rest of the template is built on.
 */
type NextRow =
  | { readonly kind: 'paths', readonly label: string, readonly paths: readonly { readonly key: string, readonly value: string }[] }
  | { readonly kind: 'command', readonly label: string, readonly command: string }

const NEXT_STEPS: readonly NextRow[] = [
  {
    kind: 'paths',
    label: 'panel.step.next.edit',
    paths: [
      { key: 'panel.half.host', value: 'src/host/remote.ts' },
      { key: 'panel.half.client', value: 'src/client/panel.tsx' },
    ],
  },
  { kind: 'command', label: 'panel.step.next.run', command: 'pnpm build && dsh plugin add -w "file:$PWD"' },
]

/**
 * Render the starter panel.
 * @param props - localization, the two injected Host calls and the retry policy.
 */
export function Panel({
  t,
  describe,
  watch,
  inspect,
  listInstalled = async (): Promise<InstalledList> => ({ root: '', plugins: [], canScaffold: true }),
  scaffold = async (_request: ScaffoldRequest): Promise<ScaffoldOutcome> => ({
    ok: false,
    code: 'local-error',
    error: 'the generator is not wired in this client',
  }),
  install = async function * (request: InstallRequest): AsyncIterable<InstallEvent> {
    // Older hosts have no installer: end the stream with a coded refusal so the panel
    // shows the same localized line it would for a Host-side local failure.
    yield {
      kind: 'done',
      ok: false,
      name: '',
      directory: request.directory,
      code: 'local-error',
      // Empty on purpose: this is our own stub, not a Host diagnostic, so the panel
      // shows only the localized `local-error` line and no English secondary text.
      message: '',
    }
  },
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
}: PanelProps): JSX.Element {
  // Generated, not fixed: `keepMounted` tabs can appear in two panes at once, and a
  // duplicated id would break `aria-labelledby` in both.
  const headingId = useId()
  const hostTitleId = useId()
  const streamTitleId = useId()
  const nextTitleId = useId()
  const contractTitleId = useId()
  const scaffoldTitleId = useId()
  const scaffoldNameId = useId()
  const scaffoldDirectoryId = useId()
  const scaffoldPluginTitleId = useId()
  const templateGroupId = useId()
  const scaffoldNameErrorId = useId()
  const scaffoldDirectoryErrorId = useId()
  const scaffoldTitleErrorId = useId()

  const [snapshot, setSnapshot] = useState<DescribeOutcome | null>(null)
  const [loading, setLoading] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [ticks, setTicks] = useState<readonly WatchTick[]>([])
  const [snapshotFailure, setSnapshotFailure] = useState<Failure | null>(null)
  const [streamFailure, setStreamFailure] = useState<Failure | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [copyAnnouncement, setCopyAnnouncement] = useState('')
  const [contract, setContract] = useState<ContractOutcome | null>(null)
  const [checking, setChecking] = useState(false)
  const [targets, setTargets] = useState<readonly InstalledPlugin[]>([])
  const [canScaffold, setCanScaffold] = useState(true)
  const [target, setTarget] = useState('')
  const [scaffoldName, setScaffoldName] = useState('')
  const [scaffoldDirectory, setScaffoldDirectory] = useState('')
  const [scaffoldPluginTitle, setScaffoldPluginTitle] = useState('')
  const [scaffoldTemplate, setScaffoldTemplate] = useState<PluginTemplate>('full')
  const [scaffolding, setScaffolding] = useState(false)
  const [scaffoldOutcome, setScaffoldOutcome] = useState<ScaffoldOutcome | null>(null)
  const [installRun, setInstallRun] = useState<InstallRun>(IDLE_INSTALL)
  const [fieldErrors, setFieldErrors] = useState({ name: false, directory: false, title: false })
  const stream = useRef<AbortController | null>(null)
  const installStream = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Focus lives on controls that disappear mid-run: the install button is disabled the
  // moment a run starts and the Stop button unmounts the moment it ends.
  const installButtonRef = useRef<HTMLButtonElement | null>(null)
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null)
  const installStatusRef = useRef<HTMLParagraphElement | null>(null)
  const previousInstallPhase = useRef<InstallPhase>('idle')
  // The slot host calls `inject()` per render, so the injected callbacks may be new
  // identities every time. Read them through a ref: the effects below must run once,
  // not once per injected identity.
  const call = useRef({ describe, watch, inspect, listInstalled, scaffold, install })
  call.current = { describe, watch, inspect, listInstalled, scaffold, install }
  // Same reasoning for the retry policy: a literal array prop must not restart the
  // mount effect and re-issue `describe` on every render.
  const backoff = useRef(retryDelaysMs)
  backoff.current = retryDelaysMs

  const refresh = useCallback(() => {
    setLoading(true)
    void (async () => {
      const delays = backoff.current
      for (let attempt = 0; ; attempt += 1) {
        const outcome = await call.current.describe()
        if (!mounted.current) return
        // `no-remote` right after mount means "the namespace is still mounting", not
        // "you did something wrong": retry before showing an error.
        if (!outcome.ok && outcome.code === 'no-remote' && attempt < delays.length) {
          await wait(delays[attempt])
          if (!mounted.current) return
          continue
        }
        setSnapshot(outcome)
        setSnapshotFailure(outcome.ok ? null : { code: outcome.code, error: outcome.error })
        // A previous stream failure must not leave a stale "failed" line behind.
        if (outcome.ok) setPhase((current) => (current === 'failed' ? 'idle' : current))
        setLoading(false)
        return
      }
    })()
  }, [])

  /**
   * Run the contract check; independent of the snapshot so a broken manifest still
   * reports. Like the snapshot, `no-remote` right after mount is the namespace still
   * mounting — the same window the retry policy names, not an error the reader caused.
   */
  const check = useCallback((which: string) => {
    setChecking(true)
    // Drop the previous target's report before the new one starts: leaving it on screen
    // next to the newly selected target makes two different packages look like one.
    setContract(null)
    void (async () => {
      const delays = backoff.current
      for (let attempt = 0; ; attempt += 1) {
        const outcome = await call.current.inspect(which === '' ? undefined : which)
        if (!mounted.current) return
        if (!outcome.ok && outcome.code === 'no-remote' && attempt < delays.length) {
          await wait(delays[attempt])
          if (!mounted.current) return
          continue
        }
        setContract(outcome)
        setChecking(false)
        return
      }
    })()
  }, [])

  /**
   * Load the sibling list and the generator capability.
   *
   * A generated package really hides step 05, so `canScaffold: false` must be applied —
   * but only once the Host has actually answered. A null answer means the Remote
   * namespace is still mounting (the same window `describe` and `inspect` retry in);
   * treating it as `false` hid step 05 permanently for a tab restored before mount.
   */
  const loadInstalled = useCallback(() => {
    void (async () => {
      const delays = backoff.current
      for (let attempt = 0; ; attempt += 1) {
        const list = await call.current.listInstalled()
        if (!mounted.current) return
        if (list === null) {
          if (attempt < delays.length) {
            await wait(delays[attempt])
            if (!mounted.current) return
            continue
          }
          // Still no answer after the budget: leave the initial (visible) state alone.
          return
        }
        setTargets(list.plugins)
        setCanScaffold(list.canScaffold)
        return
      }
    })()
  }, [])

  const start = useCallback(() => {
    stream.current?.abort()
    const controller = new AbortController()
    stream.current = controller
    setTicks([])
    setStreamFailure(null)
    setPhase('running')
    void (async () => {
      try {
        for await (const tick of call.current.watch({}, controller.signal)) {
          if (!mounted.current) return
          setTicks((previous) => [...previous, tick])
        }
        if (!mounted.current) return
        setPhase(controller.signal.aborted ? 'cancelled' : 'done')
      } catch (error) {
        if (!mounted.current) return
        if (controller.signal.aborted) {
          setPhase('cancelled')
          return
        }
        setPhase('failed')
        setStreamFailure({ code: (error as { code?: string }).code ?? 'local-error', error: String((error as Error)?.message ?? error) })
      }
    })()
  }, [])

  const stop = useCallback(() => { stream.current?.abort() }, [])

  /**
   * Open the install stream for one generated directory and fold its events into the
   * stage rows. Every update is guarded by the mounted ref and by the controller still
   * being the current one, so a superseded run (new generate, retry, unmount) cannot
   * paint over the run that replaced it.
   * @param directory - the generated plugin directory to install.
   */
  const startInstall = useCallback((directory: string) => {
    installStream.current?.abort()
    const controller = new AbortController()
    installStream.current = controller
    // A new attempt starts from clean rows: a previous failure's output and stage marks
    // must not sit next to this run's progress.
    setInstallRun({ ...IDLE_INSTALL, phase: 'running', directory, stages: { ...EMPTY_STAGES } })
    const cancelled = (): void => {
      setInstallRun((current) => ({
        ...current,
        phase: 'cancelled',
        stages: interruptedStages(current.stages),
        failure: null,
      }))
    }
    void (async () => {
      let finished = false
      // A failed stage's detail is the last-resort message for a `done` event that
      // carries no summary; the failure line itself waits for `done`, whose stable
      // code the panel can localize instead of flashing the English fallback.
      let stageDetail = ''
      try {
        for await (const event of call.current.install({ directory }, controller.signal)) {
          if (!mounted.current || installStream.current !== controller) return
          if (event.kind === 'stage') {
            const status: StageStatus = event.status === 'start' ? 'running' : event.status
            if (event.status === 'failed') stageDetail = event.detail ?? ''
            setInstallRun((current) => ({
              ...current,
              stages: { ...current.stages, [event.stage]: status },
              output: event.output === undefined ? current.output : event.output,
            }))
            continue
          }
          finished = true
          if (event.code === 'cancelled') {
            // The Host reports an abort as a terminal done event with this code; that is
            // a stopped run, not an error, so no alert and retry stays available.
            setInstallRun((current) => ({
              ...current,
              phase: 'cancelled',
              stages: interruptedStages(current.stages),
              failure: null,
              name: event.name,
              directory: event.directory === '' ? current.directory : event.directory,
            }))
            break
          }
          if (event.ok) {
            setInstallRun((current) => ({
              ...current,
              phase: 'done',
              name: event.name,
              directory: event.directory === '' ? current.directory : event.directory,
              restartRequired: event.restartRequired === true,
              failure: null,
            }))
            break
          }
          setInstallRun((current) => ({
            ...current,
            phase: 'failed',
            name: event.name,
            directory: event.directory === '' ? current.directory : event.directory,
            failure: {
              code: event.code ?? '',
              // Prefer the Host's summary; if it is empty, keep the failed stage's
              // detail so the alert is never a bare prefix.
              error: event.message !== '' ? event.message : stageDetail,
              // Kept separately so a localized code can still show the Host's own
              // explanation beneath the short translated sentence.
              ...event.message === '' ? {} : { hostMessage: event.message },
            },
          }))
          break
        }
        if (!mounted.current || installStream.current !== controller) return
        if (finished) return
        if (controller.signal.aborted) {
          cancelled()
          return
        }
        // The contract promises exactly one `done`; a stream that just stops is a
        // transport failure, and the reader needs to know the install is unverified.
        setInstallRun((current) => ({
          ...current,
          phase: 'failed',
          stages: interruptedStages(current.stages),
          failure: { code: 'bad-response', error: 'the install stream ended without a done event' },
        }))
      } catch (error) {
        if (!mounted.current || installStream.current !== controller) return
        if (controller.signal.aborted) {
          cancelled()
          return
        }
        setInstallRun((current) => ({
          ...current,
          phase: 'failed',
          stages: interruptedStages(current.stages),
          failure: {
            code: (error as { code?: string }).code ?? 'local-error',
            error: String((error as Error)?.message ?? error),
          },
        }))
      } finally {
        if (installStream.current === controller) installStream.current = null
      }
    })()
  }, [])

  const cancelInstall = useCallback(() => { installStream.current?.abort() }, [])

  /** Hand the filled-in form to the generator; the panel only renders what comes back. */
  const generate = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Enter in a field can submit past a disabled button, so both required fields are
    // checked here instead of relying on the browser's native bubble: the error is
    // rendered in the panel, in the reader's language, and associated with the field.
    const missingName = scaffoldName.trim().length === 0
    const missingDirectory = scaffoldDirectory.trim().length === 0
    const title = scaffoldPluginTitle.trim()
    // The title is display text: refuse overlong values and control characters here so
    // the reader gets a localized field error, and again on the Host for direct calls.
    const titleInvalid = title.length > 0
      && (title.length > TITLE_MAX || titleHasControl(title) || titleHasControl(scaffoldPluginTitle))
    setFieldErrors({ name: missingName, directory: missingDirectory, title: titleInvalid })
    if (missingName || missingDirectory || titleInvalid) return
    // A new generation replaces the previous output, so any install of that output is
    // stopped and its rows are cleared; the old run's loop ignores itself once the
    // controller is no longer current.
    installStream.current?.abort()
    installStream.current = null
    setInstallRun(IDLE_INSTALL)
    const request: ScaffoldRequest = {
      name: scaffoldName.trim(),
      directory: scaffoldDirectory.trim(),
      ...title === '' ? {} : { title },
      template: scaffoldTemplate,
    }
    setScaffolding(true)
    setScaffoldOutcome(null)
    void (async () => {
      try {
        const outcome = await call.current.scaffold(request)
        if (!mounted.current) return
        setScaffoldOutcome(outcome)
      } catch (error) {
        // The injected call reports failures as values; a throwing stub is still not
        // allowed to take the pane down, so it degrades to the same local error.
        if (!mounted.current) return
        setScaffoldOutcome({ ok: false, code: 'local-error', error: String((error as Error)?.message ?? error) })
      } finally {
        if (mounted.current) setScaffolding(false)
      }
    })()
  }, [scaffoldName, scaffoldDirectory, scaffoldPluginTitle, scaffoldTemplate])

  /**
   * Copy one command, falling back to selecting it in place: a webview may refuse the
   * clipboard API, and a dead button with no feedback is worse than a selection.
   * @param row - the row whose command is copied, also the feedback key.
   * @param command - the text to copy.
   * @param button - the pressed button; its sibling holds the command to select.
   * @param label - localized name of what is copied, announced with the outcome.
   */
  const copy = useCallback(async (row: string, command: string, button?: HTMLElement, label?: string) => {
    try {
      await navigator.clipboard.writeText(command)
      if (!mounted.current) return
      setCopied(row)
      setCopyAnnouncement(`${t('panel.copied')}${label === undefined ? '' : ` ${label}`}`)
      if (copyTimer.current !== null) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => {
        copyTimer.current = null
        if (mounted.current) {
          setCopied(null)
          setCopyAnnouncement('')
        }
      }, 1600)
    } catch {
      // Clipboard refused: leave the text selected so ⌘C / Ctrl+C still works. The
      // sibling is found from the button, so a `keepMounted` twin pane is unaffected.
      setCopyAnnouncement(`${t('panel.copy.failed')}${label === undefined ? '' : ` ${label}`}`)
      const target = button?.previousElementSibling as HTMLElement | null | undefined
      if (target === null || target === undefined) return
      const range = document.createRange()
      range.selectNodeContents(target)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
  }, [t])

  useEffect(() => {
    mounted.current = true
    refresh()
    check('')
    loadInstalled()
    return () => {
      mounted.current = false
      stream.current?.abort()
      installStream.current?.abort()
      if (copyTimer.current !== null) {
        clearTimeout(copyTimer.current)
        copyTimer.current = null
      }
    }
  }, [refresh, check, loadInstalled])

  // Move keyboard focus with the run instead of letting it fall back to the document
  // body: on start it lands on Stop (the install button just became disabled), and on
  // settle it continues on Retry when there is one, or on the status line after a
  // successful install (whose button is now disabled).
  useEffect(() => {
    const previous = previousInstallPhase.current
    previousInstallPhase.current = installRun.phase
    if (previous === installRun.phase) return
    const active = document.activeElement
    const focusLost = active === null || active === document.body
    if (installRun.phase === 'running') {
      // Only pull focus when it sat on the control that just went disabled or was
      // already lost; a reader who moved elsewhere deliberately keeps their place.
      if (focusLost || active === installButtonRef.current) cancelButtonRef.current?.focus()
      return
    }
    if (previous !== 'running') return
    // The Stop button is gone. Continue on the install/retry button when it is usable,
    // otherwise put focus on the status line so the outcome is read in place.
    if (!focusLost && active !== cancelButtonRef.current) return
    const next = installButtonRef.current
    if (next !== null && !next.disabled) {
      next.focus()
      return
    }
    installStatusRef.current?.focus()
  }, [installRun.phase])

  const online = snapshot !== null && snapshot.ok && snapshotFailure === null
  const status = snapshotFailure !== null
    ? 'disconnected'
    : online
      ? 'connected'
      : 'connecting'
  const running = phase === 'running'
  const diagnostics = snapshot !== null && snapshot.ok ? snapshot.diagnostics : null
  const scaffoldOutput = scaffoldOutcome !== null && scaffoldOutcome.ok
    ? outputTail(scaffoldOutcome.result.output)
    : ''
  const scaffoldFailureKey = scaffoldOutcome !== null && scaffoldOutcome.ok && !scaffoldOutcome.result.ok
    ? SCAFFOLD_ERROR_KEYS[scaffoldOutcome.result.code ?? '']
    : undefined
  /** Directory of the successful generation, or empty while there is nothing to install. */
  const generatedDirectory = scaffoldOutcome !== null && scaffoldOutcome.ok && scaffoldOutcome.result.ok
    ? scaffoldOutcome.result.directory
    : ''
  const installing = installRun.phase === 'running'
  const installOutputTail = outputTail(installRun.output)
  /**
   * What the install button opens the stream for. A retry reuses the canonical
   * directory the Host reported in `done` when it gave one (it may differ from the
   * scaffold path on macOS symlinks or `~` expansion); the raw generated path is only
   * the fallback before any `done` has arrived.
   */
  const installTarget = installRun.directory !== '' ? installRun.directory : generatedDirectory
  /** Host's own explanation shown under a localized failure, when there is one. */
  const installHostDetail = installRun.failure === null ? null : installHostMessageText(installRun.failure)
  /** A generator run needs both required fields; an empty submit can only fail. */
  const scaffoldReady = scaffoldName.trim().length > 0 && scaffoldDirectory.trim().length > 0

  return (
    <section className={C('panel')} aria-labelledby={headingId}>
      <header className={C('header')}>
        <h2 id={headingId} className={C('heading')}>{t('panel.heading')}</h2>
        <p className={C('lead')}>{t('panel.lead')}</p>
      </header>

      {/* One persistent polite region for clipboard outcomes: the button label change
          alone is not announced by every screen reader, and a refused clipboard used
          to be completely silent. */}
      <span className={C('srOnly')} role="status" aria-live="polite" data-copy-status>{copyAnnouncement}</span>

      {/* 01 — the unary call: the snapshot is evidence, not the subject. */}
      <section className={C('step')} aria-labelledby={hostTitleId}>
        <div className={C('stepHead')}>
          <span className={C('stepNumber')} aria-hidden="true">01</span>
          <h3 id={hostTitleId} className={C('stepTitle')}>{t('panel.step.host.title')}</h3>
          <span className={C('status')} data-state={status}>
            <span className={C('statusDot')} aria-hidden="true" />
            {t(`panel.status.${status}`)}
          </span>
        </div>
        <p className={C('desc')}>{t('panel.step.host.desc')}</p>

        <div className={C('card')}>
          {snapshotFailure !== null
            ? <p className={C('error')} role="alert">{t('panel.error')} {failureText(t, snapshotFailure)}</p>
            : null}
          {diagnostics !== null
            ? (
                <div className={C('facts')}>
                  <p className={C('fact')}>
                    <span className={C('factKey')}>{t('panel.meta.runtime')}</span>
                    <span className={C('factValue')}>Node {diagnostics.node} · {diagnostics.platform} {diagnostics.arch} · {t('panel.meta.uptime')} {uptime(diagnostics.uptimeSeconds)}</span>
                  </p>
                  <p className={C('fact')}>
                    <span className={C('factKey')}>{t('panel.meta.workspace')}</span>
                    <span className={C('factValue')} title={diagnostics.workspace ?? ''}>{diagnostics.workspace ?? '—'}</span>
                  </p>
                </div>
              )
            : <p className={C('fact')}><span className={C('factValue')}>{t('panel.loading')}</span></p>}
          <div className={C('cardFoot')}>
            <span className={C('stamp')}>
              {diagnostics === null ? '' : `${t('panel.atLabel')} ${clock(diagnostics.at)}`}
            </span>
            <button type="button" className={C('button')} onClick={refresh} disabled={loading}>
              {loading ? t('panel.loading') : t('panel.refresh')}
            </button>
          </div>
        </div>
      </section>

      {/* 02 — the stream: the line is the subject, so it gets the only moving part. */}
      <section className={C('step')} aria-labelledby={streamTitleId}>
        <div className={C('stepHead')}>
          <span className={C('stepNumber')} aria-hidden="true">02</span>
          <h3 id={streamTitleId} className={C('stepTitle')}>{t('panel.step.stream.title')}</h3>
          <button type="button" className={C('button')} onClick={running ? stop : start}>
            {running ? t('panel.watch.stop') : t('panel.watch.start')}
          </button>
        </div>
        <p className={C('desc')}>{t('panel.step.stream.desc')}</p>

        <div className={C('rail')} data-phase={phase}>
          <span className={C('endpoint')}>{t('panel.endpoint.host')}</span>
          <span className={C('track')}>
            <ol className={C('dots')} aria-hidden="true">
              {ticks.map((tick) => <li key={tick.index} className={C('dot')} data-tick={tick.index} />)}
              {running ? <li className={C('dot')} data-pending="true" /> : null}
            </ol>
          </span>
          <span className={C('endpoint')}>{t('panel.endpoint.client')}</span>
        </div>

        {/* The live region carries the phase, so a screen reader hears "done" and
            "cancelled" — the point of the cancellation demo. `aria-busy` keeps the
            running period quiet instead of narrating every tick. */}
        <p className={C('phase')} role="status" aria-live="polite" aria-busy={running}>
          {phaseLabel(t, phase)}
          {ticks.length === 0 ? '' : ` · ${ticks.length} ${t('panel.watch.ticks')}`}
        </p>
        {streamFailure === null
          ? null
          : <p className={C('error')} role="alert">{t('panel.error')} {failureText(t, streamFailure)}</p>}
      </section>

      {/* 03 — the contract check: the part the platform does not do for you. */}
      <section className={C('step')} aria-labelledby={contractTitleId}>
        <div className={C('stepHead')}>
          <span className={C('stepNumber')} aria-hidden="true">03</span>
          <h3 id={contractTitleId} className={C('stepTitle')}>{t('panel.step.contract.title')}</h3>
          <button type="button" className={C('button')} onClick={() => check(target)} disabled={checking}>
            {checking ? t('panel.loading') : t('panel.contract.run')}
          </button>
        </div>
        <p className={C('desc')}>{t('panel.step.contract.desc')}</p>
        {targets.length > 1
          ? (
              <label className={C('targetRow')}>
                <span className={C('commandLabel')}>{t('panel.contract.target')}</span>
                <select
                  className={C('select')}
                  value={target}
                  onChange={(event) => { setTarget(event.currentTarget.value); check(event.currentTarget.value) }}
                >
                  <option value="">{t('panel.contract.self')}</option>
                  {targets.map((plugin) => (
                    <option key={plugin.name} value={plugin.name}>{plugin.name}</option>
                  ))}
                </select>
              </label>
            )
          : null}

        {contract === null
          ? <p className={C('phase')} aria-live="polite">{checking ? t('panel.loading') : ''}</p>
          : contract.ok
            ? (
                <ul className={C('findings')}>
                  {contract.report.findings.map((item) => (
                    <li key={item.id} className={C('finding')} data-level={item.level}>
                      <span className={C('findingMark')} aria-hidden="true" />
                      {/* The level is also a word: the colour dot alone is invisible to
                          a screen reader and to a reader who cannot tell red from green. */}
                      <span className={C('findingHead')}>
                        <span className={C('findingLevel')} data-level={item.level}>{t(`panel.contract.${item.level}`)}</span>
                        <span className={C('findingLabel')}>{t(`panel.contract.id.${item.id}`)}</span>
                      </span>
                      <code className={C('findingDetail')} title={item.fix ?? item.detail}>{item.detail}</code>
                      {item.fix === undefined
                        ? null
                        : <span className={C('findingFix')}>{t('panel.contract.fix')} {item.fix}</span>}
                    </li>
                  ))}
                </ul>
              )
            : <p className={C('error')} role="alert">{t('panel.error')} {failureText(t, { code: contract.code, error: contract.error })}</p>}

        {contract !== null && contract.ok
          ? (
              <div className={C('contractFoot')}>
                {/* Announce the finished report once, politely, instead of only drawing it. */}
                <span className={C('stamp')} role="status" aria-live="polite">
                  {t('panel.contract.pass')} {count(contract.report.findings, 'pass')}
                  {' · '}{t('panel.contract.warn')} {count(contract.report.findings, 'warn')}
                  {' · '}{t('panel.contract.fail')} {count(contract.report.findings, 'fail')}
                </span>
                <button
                  type="button"
                  className={C('copy')}
                  aria-label={`${copied === 'contract' ? t('panel.copied') : t('panel.copy')} ${t('panel.step.contract.title')}`}
                  onClick={(event) => { void copy('contract', reportText(t, contract.report), event.currentTarget, t('panel.step.contract.title')) }}
                >
                  {copied === 'contract' ? t('panel.copied') : t('panel.copy')}
                </button>
              </div>
            )
          : null}
      </section>

      {/* 03 — hand-off: the reason the template exists. */}
      <section className={C('step')} aria-labelledby={nextTitleId}>
        <div className={C('stepHead')}>
          <span className={C('stepNumber')} aria-hidden="true">04</span>
          <h3 id={nextTitleId} className={C('stepTitle')}>{t('panel.step.next.title')}</h3>
        </div>
        <p className={C('desc')}>{t('panel.step.next.desc')}</p>
        <ul className={C('commands')}>
          {NEXT_STEPS.map((row) => (
            <li key={row.label} className={C('command')}>
              <span className={C('commandLabel')}>{t(row.label)}</span>
              {row.kind === 'paths'
                ? (
                    <span className={C('paths')}>
                      {row.paths.map((path) => (
                        <span key={path.value} className={C('pathRow')}>
                          <span className={C('pathHalf')}>{t(path.key)}</span>
                          <code className={C('pathValue')}>{path.value}</code>
                        </span>
                      ))}
                    </span>
                  )
                : (
                    <span className={C('commandBody')}>
                      <code className={C('code')}>{row.command}</code>
                      <button
                        type="button"
                        className={C('copy')}
                        aria-label={`${copied === row.label ? t('panel.copied') : t('panel.copy')} ${t(row.label)}`}
                        onClick={(event) => { void copy(row.label, row.command, event.currentTarget, t(row.label)) }}
                      >
                        {copied === row.label ? t('panel.copied') : t('panel.copy')}
                      </button>
                    </span>
                  )}
            </li>
          ))}
        </ul>
        <p className={C('docs')}>{t('panel.step.next.docs')}</p>
      </section>

      {/* 05 — the generator: the last thing the template does is make itself redundant. */}
      {canScaffold ? (
      <section className={C('step')} aria-labelledby={scaffoldTitleId}>
        <div className={C('stepHead')}>
          <span className={C('stepNumber')} aria-hidden="true">05</span>
          <h3 id={scaffoldTitleId} className={C('stepTitle')}>{t('panel.step.scaffold.title')}</h3>
        </div>
        <p className={C('desc')}>{t('panel.step.scaffold.desc')}</p>

        <form className={C('scaffoldForm')} onSubmit={generate} aria-busy={scaffolding}>
          <div className={C('field')}>
            <label className={C('fieldLabel')} htmlFor={scaffoldNameId}>{t('panel.scaffold.name')}</label>
            <input
              id={scaffoldNameId}
              className={C('input')}
              type="text"
              value={scaffoldName}
              placeholder="@acme/todo-panel"
              aria-required="true"
              aria-invalid={fieldErrors.name || undefined}
              aria-describedby={fieldErrors.name ? scaffoldNameErrorId : undefined}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setScaffoldName(event.currentTarget.value)
                setFieldErrors((current) => (current.name ? { ...current, name: false } : current))
              }}
            />
            {fieldErrors.name
              ? <p id={scaffoldNameErrorId} className={C('fieldError')} role="alert">{t('panel.scaffold.error.name')}</p>
              : null}
          </div>
          <div className={C('field')}>
            <label className={C('fieldLabel')} htmlFor={scaffoldDirectoryId}>{t('panel.scaffold.directory')}</label>
            <input
              id={scaffoldDirectoryId}
              className={C('input')}
              type="text"
              value={scaffoldDirectory}
              placeholder="~/dsh-plugins/todo-panel"
              aria-required="true"
              aria-invalid={fieldErrors.directory || undefined}
              aria-describedby={fieldErrors.directory ? scaffoldDirectoryErrorId : undefined}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setScaffoldDirectory(event.currentTarget.value)
                setFieldErrors((current) => (current.directory ? { ...current, directory: false } : current))
              }}
            />
            {fieldErrors.directory
              ? <p id={scaffoldDirectoryErrorId} className={C('fieldError')} role="alert">{t('panel.scaffold.error.directory')}</p>
              : null}
          </div>
          <div className={C('field')}>
            <label className={C('fieldLabel')} htmlFor={scaffoldPluginTitleId}>{t('panel.scaffold.title')}</label>
            <input
              id={scaffoldPluginTitleId}
              className={C('input')}
              type="text"
              value={scaffoldPluginTitle}
              placeholder="Todo Panel"
              maxLength={TITLE_MAX}
              aria-invalid={fieldErrors.title || undefined}
              aria-describedby={fieldErrors.title ? scaffoldTitleErrorId : undefined}
              autoComplete="off"
              onChange={(event) => {
                setScaffoldPluginTitle(event.currentTarget.value)
                setFieldErrors((current) => (current.title ? { ...current, title: false } : current))
              }}
            />
            {fieldErrors.title
              ? <p id={scaffoldTitleErrorId} className={C('fieldError')} role="alert">{t('panel.scaffold.error.title-invalid')}</p>
              : null}
          </div>
          {/* One native radio per template in a fieldset: the template shape is a choice between
              named cards driven by PLUGIN_TEMPLATES, and the legend names the group for
              screen readers. */}
          <fieldset className={C('templates')}>
            <legend className={C('fieldLabel')}>{t('panel.scaffold.template.legend')}</legend>
            <div className={C('templateGrid')}>
              {PLUGIN_TEMPLATES.map((template) => {
                const key = TEMPLATE_LOCALE_KEY[template]
                const selected = scaffoldTemplate === template
                return (
                  <label key={template} className={C('templateCard')} data-template={template} data-selected={selected}>
                    <input
                      className={C('checkbox')}
                      type="radio"
                      name={templateGroupId}
                      value={template}
                      checked={selected}
                      onChange={() => { setScaffoldTemplate(template) }}
                    />
                    <span className={C('templateBody')}>
                      <span className={C('templateTitle')}>{t(`panel.scaffold.template.${key}`)}</span>
                      <span className={C('templateDesc')}>{t(`panel.scaffold.template.${key}.desc`)}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
          <div className={C('formFoot')}>
            <button type="submit" className={C('button')} disabled={scaffolding || installing || !scaffoldReady}>
              {scaffolding ? t('panel.scaffold.running') : t('panel.scaffold.run')}
            </button>
          </div>
        </form>

        {scaffoldOutcome === null
          ? null
          : scaffoldOutcome.ok && scaffoldOutcome.result.ok
              ? (
                <>
                  {/* The output stays the finished generation's evidence; the install
                      flow below is a sibling so its own live region never nests here. */}
                  <div className={C('scaffoldResult')} role="status" aria-live="polite">
                    <span className={C('fieldLabel')}>{t('panel.scaffold.output')}</span>
                    <pre className={C('scaffoldOutput')} tabIndex={0} aria-label={t('panel.scaffold.output')}>
                      <code className={C('scaffoldDirectory')}>{generatedDirectory}</code>
                      {scaffoldOutput === '' ? null : `\n${scaffoldOutput}`}
                    </pre>
                  </div>
                  <div className={C('installPanel')} data-install-phase={installRun.phase}>
                    <div className={C('installBar')}>
                      <button
                        ref={installButtonRef}
                        type="button"
                        className={`${C('button')} ${C('primary')}`}
                        onClick={() => { startInstall(installTarget) }}
                        disabled={installing || installRun.phase === 'done'}
                      >
                        {installButtonLabel(t, installRun.phase)}
                      </button>
                      {installing
                        ? <button ref={cancelButtonRef} type="button" className={C('button')} onClick={cancelInstall}>{t('panel.install.cancel')}</button>
                        : null}
                    </div>
                    {installRun.phase === 'idle'
                      ? null
                      : (
                        <div className={C('installProgress')}>
                          {/* One row per wire stage in pipeline order. The status word is
                              render text, so the state is never carried by colour alone. */}
                          <ol className={C('stages')} aria-label={t('panel.install.stages')}>
                            {INSTALL_STAGES.map((stage) => (
                              <li key={stage} className={C('stageRow')} data-stage={stage} data-state={installRun.stages[stage]}>
                                <span className={C('stageDot')} aria-hidden="true" />
                                <span className={C('stageName')}>{t(`panel.install.stage.${stage}`)}</span>
                                <span className={C('stageStatus')}>{t(`panel.install.stage.status.${installRun.stages[stage]}`)}</span>
                              </li>
                            ))}
                          </ol>
                          {installOutputTail === ''
                            ? null
                            : (
                              <pre className={C('installOutput')} tabIndex={0} aria-label={t('panel.install.output')}>
                                {installOutputTail}
                              </pre>
                            )}
                          {installRun.failure === null
                            ? null
                            : (
                              // One alert for both lines: the localized sentence is the
                              // headline, and the Host's own message stays underneath so
                              // detailed diagnostics are never swallowed by the short copy.
                              <div className={C('installError')} role="alert">
                                <p className={C('error')}>
                                  {t('panel.install.failed')} {installFailureText(t, installRun.failure)}
                                </p>
                                {installHostDetail === null
                                  ? null
                                  : (
                                    <p className={C('installDetail')}>
                                      {t('panel.install.hostMessage')} {installHostDetail}
                                    </p>
                                  )}
                              </div>
                            )}
                          <p
                            ref={installStatusRef}
                            className={`${C('phase')} ${C('installStatus')}`}
                            role="status"
                            aria-live="polite"
                            aria-busy={installing}
                            tabIndex={-1}
                          >
                            {installPhaseText(t, installRun)}
                          </p>
                        </div>
                      )}
                  </div>
                </>
              )
            : scaffoldOutcome.ok
              ? (
                  <p className={`${C('error')} ${C('scaffoldError')}`} role="alert">
                    {t('panel.scaffold.failed')}{' '}
                    {scaffoldFailureKey === undefined
                      ? (scaffoldOutput === '' ? t('panel.error.local') : scaffoldOutput)
                      : t(scaffoldFailureKey)}
                  </p>
                )
              : (
                  <p className={`${C('error')} ${C('scaffoldError')}`} role="alert">
                    {t('panel.scaffold.failed')} {scaffoldFailureText(t, scaffoldOutcome)}
                  </p>
                )}
      </section>
      ) : null}

      {/* starter-star:start — the starter's own Star ask; a generated plugin has no repository. */}
      <div className={C('star')}>
        <p className={C('starAsk')}>{t('star.ask')}</p>
        <a
          className={C('starLink')}
          href="https://github.com/Jiyr0119/dsh-plugin-starter"
          target="_blank"
          rel="noreferrer"
        >
          {t('star.cta')}
        </a>
      </div>
      {/* starter-star:end */}
    </section>
  )
}

/**
 * Display one Host timestamp in the reader's timezone.
 * @param iso - ISO-8601 timestamp from the Host.
 * @returns a local `HH:MM:SS` clock reading.
 */
function clock(iso: string): string {
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? iso.slice(11, 19) : at.toLocaleTimeString(undefined, { hour12: false })
}

/**
 * Compact duration for the uptime fact.
 * @param seconds - whole seconds since the Host started.
 * @returns e.g. `42s`, `3m 07s`, `2h 11m`.
 */
function uptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  if (minutes > 0) return `${minutes}m ${String(rest).padStart(2, '0')}s`
  return `${rest}s`
}

/**
 * Localized line for the probe phase.
 * @param t - namespace-bound translate.
 * @param phase - current phase.
 * @returns the paragraph text.
 */
function phaseLabel(t: (key: string) => string, phase: Phase): string {
  switch (phase) {
    case 'running': return t('panel.watch.running')
    case 'done': return t('panel.watch.done')
    case 'cancelled': return t('panel.watch.cancelled')
    // `failed` renders no phase line: the error paragraph states it once.
    case 'failed': return ''
    default: return t('panel.watch.idle')
  }
}

/**
 * Localized text for one failure, falling back to the carried diagnostic.
 * @param t - namespace-bound translate.
 * @param failure - the failed call.
 * @returns the line shown after the "call failed" prefix.
 */
function failureText(t: (key: string) => string, failure: Failure): string {
  const key = FAILURE_KEYS[failure.code]
  return key === undefined ? failure.error : t(key)
}

/**
 * Localized text for a scaffold failure that arrives outside a {@link ScaffoldResult}
 * (a Remote error envelope): known scaffold codes are explained in the panel's own
 * language, then the shared transport mapping applies. Refusals carried inside a
 * `ScaffoldResult` are localized through {@link SCAFFOLD_ERROR_KEYS} directly in the render.
 * @param t - namespace-bound translate.
 * @param failure - the failed generator call.
 * @returns the line shown after the "generation failed" prefix.
 */
function scaffoldFailureText(t: (key: string) => string, failure: Failure): string {
  const key = SCAFFOLD_ERROR_KEYS[failure.code]
  return key === undefined ? failureText(t, failure) : t(key)
}

/**
 * Turn stages that were still in flight when a run stopped back into "pending".
 * A stopped row must not keep claiming to be running once the stream is gone.
 * @param stages - stage rows at the moment the run stopped.
 * @returns a copy where no row is left `running`.
 */
function interruptedStages(stages: Readonly<Record<InstallStage, StageStatus>>): Readonly<Record<InstallStage, StageStatus>> {
  const next: Record<InstallStage, StageStatus> = { ...stages }
  for (const stage of INSTALL_STAGES) {
    if (next[stage] === 'running') next[stage] = 'pending'
  }
  return next
}

/**
 * Label for the install button, which also carries the run's primary state cue.
 * @param t - namespace-bound translate.
 * @param phase - current install phase.
 * @returns the button text.
 */
function installButtonLabel(t: (key: string) => string, phase: InstallPhase): string {
  switch (phase) {
    case 'running': return t('panel.install.running')
    case 'done': return t('panel.install.installed')
    case 'failed':
    case 'cancelled': return t('panel.install.retry')
    default: return t('panel.install.run')
  }
}

/**
 * Localized line for the install live region.
 * @param t - namespace-bound translate.
 * @param run - the current install attempt.
 * @returns the status paragraph text; empty while failed, where the alert states it once.
 */
function installPhaseText(t: (key: string) => string, run: InstallRun): string {
  switch (run.phase) {
    case 'running': {
      // Name the stage in flight so each start/ok transition changes this line; the
      // stage list below it stays the detailed record.
      const active = INSTALL_STAGES.find((stage) => run.stages[stage] === 'running')
      return active === undefined
        ? t('panel.install.running')
        : `${t('panel.install.running')} · ${t(`panel.install.stage.${active}`)}`
    }
    case 'done': {
      const name = run.name !== '' ? run.name : run.directory
      const line = `${t('panel.install.success')} ${name}`
      return run.restartRequired ? `${line} ${t('panel.install.restartHint')}` : line
    }
    case 'cancelled': return t('panel.install.cancelled')
    // `failed` renders no phase line: the error paragraph states it once.
    case 'failed': return ''
    default: return ''
  }
}

/**
 * Localized text for one install failure, falling back to the Host's message.
 * @param t - namespace-bound translate.
 * @param failure - the coded failure.
 * @returns the line shown after the "install failed" prefix.
 */
function installFailureText(t: (key: string) => string, failure: Failure): string {
  const key = INSTALL_ERROR_KEYS[failure.code]
  if (key !== undefined) return t(key)
  return failure.error !== '' ? failure.error : t('panel.install.error.local-error')
}

/**
 * Secondary line under a localized install failure: the Host's own `done.message`.
 *
 * Only known codes get one — an unknown code already renders the Host message as the
 * primary text, so repeating it would say the same thing twice. A transport failure
 * carries no Host message and therefore no secondary line.
 * @param failure - the coded failure.
 * @returns the Host message to show underneath, or null when there is none.
 */
function installHostMessageText(failure: InstallFailure): string | null {
  if (failure.hostMessage === undefined || failure.hostMessage === '') return null
  return INSTALL_ERROR_KEYS[failure.code] === undefined ? null : failure.hostMessage
}


/**
 * Count findings at one level.
 * @param findings - report rows.
 * @param level - level to count.
 * @returns how many rows carry it.
 */
function count(findings: readonly ContractFinding[], level: ContractFinding['level']): number {
  return findings.filter((item) => item.level === level).length
}

/**
 * Render the report as the text a reader pastes into an issue.
 * @param t - namespace-bound translate (level words follow the UI language).
 * @param report - the inspected report.
 * @returns one `level  id  detail` line per finding.
 */
function reportText(t: (key: string) => string, report: ContractReport): string {
  const lines = report.findings.map((item) => `${item.level}\t${item.id}\t${item.detail}`)
  // The root is omitted when `showWorkspacePath` is off, so the copied report does not
  // carry a Host path the user did not opt into.
  const header = [`checked ${report.checkedAt}`, ...(report.root === '' ? [] : [`root ${report.root}`])]
  return [...header, ...lines].join('\n')
}

/**
 * Keep only the useful tail of generator output: the first page is progress noise and
 * the actionable line is almost always at the end.
 * @param output - combined stdout/stderr from the Host.
 * @returns at most {@link OUTPUT_TAIL_LINES} trailing lines, without trailing blanks.
 */
function outputTail(output: string): string {
  const lines = output.replace(/\r\n?/gu, '\n').split('\n')
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines.slice(-OUTPUT_TAIL_LINES).join('\n')
}
