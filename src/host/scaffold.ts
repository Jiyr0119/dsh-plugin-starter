/**
 * Host-side bridge to the generator this package ships.
 *
 * The panel asks the Host to create a new plugin, so this module owns the three things
 * the browser half must not decide on its own:
 *
 * - **the target directory** — `~` is expanded on the Host (the browser has no home
 *   directory) and everything else is resolved to an absolute path, because the
 *   generator refuses to overwrite a directory that already holds files;
 * - **the package name** — validated before spawning, so an obvious typo yields a
 *   readable reason instead of a copied tree and a late failure;
 * - **the child process** — `execFile` (never a shell), bounded by a timeout and a
 *   buffer limit, merging stdout and stderr into the short tail the panel renders.
 *
 * Nothing here throws: an invalid request and a failed run both answer with
 * `{ ok: false }`, because a Remote method that rejects loses the reason it found.
 *
 * @module @jiyr0119/dsh-plugin-starter/host/scaffold
 */
import { execFile } from 'node:child_process'
import type { ExecFileOptionsWithStringEncoding } from 'node:child_process'
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import type { ScaffoldRequest, ScaffoldResult } from '../shared'
import { TITLE_MAX, titleHasControl, validTitle } from '../shared'

/** The generator copies a whole repository; a slow disk is not a hang. */
const TIMEOUT_MS = 120_000

/** Upper bound for the merged child output; the panel only shows the tail. */
const MAX_BUFFER = 8 * 1024 * 1024

/** How much of that output travels back over the wire. */
const OUTPUT_TAIL = 4000

/**
 * npm-acceptable name: lowercase letters, digits, `.`, `_`, `-`, and an optional
 * `@scope/` prefix. Leading `.`/`_` is rejected, matching what npm itself refuses.
 */
const NAME_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u

/** Why a target directory was refused, as a stable code the panel localizes. */
const DIRECTORY_REFUSED = 'directory-not-allowed'

/** Why an explicit display title was refused, as a stable code the panel localizes. */
const TITLE_REFUSED = 'title-invalid'

/**
 * Expand the one path form the panel offers, then make it absolute.
 * @param directory - raw target from the request.
 * @returns an absolute target path.
 */
function normalizeDirectory(directory: string): string {
  if (directory === '~') return homedir()
  if (directory.startsWith('~/') || directory.startsWith('~\\')) return resolve(homedir(), directory.slice(2))
  return resolve(directory)
}

/** True when `child` is `parent` or sits underneath it (both normalised absolute). */
function within(parent: string, child: string): boolean {
  return child === parent || child.startsWith(`${parent}${sep}`)
}

/**
 * Resolve a path with every existing ancestor's real path: `/tmp` and `/private/tmp`
 * are the same directory on macOS, and a symlinked parent must not hide the target
 * from the allow-list checks. The non-existing tail is appended verbatim.
 * @param path - absolute or relative path.
 * @returns the canonical absolute path.
 */
function canonicalPath(path: string): string {
  let current = resolve(path)
  const suffix: string[] = []
  while (!existsSync(current)) {
    const parent = dirname(current)
    if (parent === current) return resolve(path)
    suffix.unshift(basename(current))
    current = parent
  }
  try {
    return resolve(realpathSync(current), ...suffix)
  } catch {
    return resolve(path)
  }
}

/** A refused target: the stable code plus an English fallback for clients without it. */
interface DirectoryRefusal {
  readonly code: typeof DIRECTORY_REFUSED
  readonly directory: string
  readonly output: string
}

/**
 * The generator copies a whole repository, so its target is a write capability. Refuse
 * anything that could overwrite the harness's own state or the running template:
 * `~/.dsh` and the active profile root, the package that owns the generator, a file,
 * and an existing non-empty directory. The check uses real paths, so a symlink cannot
 * point the write at one of those roots while looking like a harmless temp directory.
 *
 * @param packageRoot - the installed package that owns the generator.
 * @param raw - the target directory as typed in the panel.
 * @returns the absolute target, or the refusal to report.
 */
function resolveTarget(packageRoot: string, raw: string): { directory: string, refusal?: DirectoryRefusal } {
  const directory = normalizeDirectory(raw)
  const target = canonicalPath(directory)
  const refuse = (output: string): { directory: string, refusal: DirectoryRefusal } => ({
    directory,
    refusal: { code: DIRECTORY_REFUSED, directory, output },
  })

  // Never write inside the template's own installed copy.
  if (within(canonicalPath(packageRoot), target)) {
    return refuse('target directory is outside the allowed roots: choose an empty directory outside this package')
  }

  // `~/.dsh` holds the profiles and their installed copies; the active DSH home may be
  // somewhere else entirely, so both roots are checked.
  const home = canonicalPath(homedir())
  const defaultHome = resolve(home, '.dsh')
  const activeHome = canonicalPath(resolve(process.env.DSH_HOME ?? join(home, '.dsh')))
  if (within(defaultHome, target) || within(activeHome, target)) {
    return refuse('target directory is outside the allowed roots: choose an empty directory outside ~/.dsh and the active profile')
  }

  if (existsSync(directory)) {
    try {
      if (!statSync(directory).isDirectory()) return refuse('target directory must be empty or missing')
      if (readdirSync(directory).length > 0) return refuse('target directory must be empty or missing')
    } catch {
      return refuse('target directory is not readable')
    }
  }
  return { directory }
}

/**
 * Keep the useful end of the generator output.
 * @param text - merged stdout and stderr.
 * @returns the trimmed tail, at most {@link OUTPUT_TAIL} characters.
 */
function tail(text: string): string {
  const trimmed = text.trimEnd()
  return trimmed.length > OUTPUT_TAIL ? trimmed.slice(-OUTPUT_TAIL) : trimmed
}

/** What one generator run produced, before it is shaped into a wire result. */
interface RunOutcome {
  ok: boolean
  output: string
}

/**
 * Spawn the generator once and collect its output.
 * @param packageRoot - installed package directory that owns the generator script.
 * @param args - arguments after the script path.
 * @returns exit status and the merged output; never rejects.
 */
function runGenerator(packageRoot: string, args: readonly string[]): Promise<RunOutcome> {
  return new Promise<RunOutcome>((settle) => {
    const options: ExecFileOptionsWithStringEncoding = {
      cwd: packageRoot,
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      encoding: 'utf8',
      windowsHide: true,
    }
    execFile(process.execPath, [...args], options, (error, stdout, stderr) => {
      const output = tail(`${stdout}${stderr}`)
      if (error === null) {
        settle({ ok: true, output })
        return
      }
      // A timeout or a signal still has a reason worth showing; only fall back to the
      // error message when the child printed nothing at all.
      settle({ ok: false, output: output.length > 0 ? output : error.message })
    })
  })
}

/**
 * Run the generator bundled with this package.
 *
 * Validation happens before spawning: an unreadable request returns the same
 * {@link ScaffoldResult} shape as a failed run, with the resolved directory (or the
 * raw value when it could not be resolved) and the reason in `output`.
 *
 * @param packageRoot - absolute package root that owns the bundled generator.
 * @param request - `{ name, directory, title?, hostOnly? }` from the panel.
 * @returns the generator outcome; never rejects.
 */
export async function runScaffold(packageRoot: string, request: ScaffoldRequest): Promise<ScaffoldResult> {
  const rawDirectory = typeof request?.directory === 'string' ? request.directory : ''
  if (rawDirectory.trim().length === 0) {
    return { ok: false, directory: rawDirectory, output: 'a target directory is required' }
  }
  const target = resolveTarget(packageRoot, rawDirectory)
  if (target.refusal !== undefined) {
    return { ok: false, ...target.refusal }
  }
  const { directory } = target

  const name = typeof request?.name === 'string' ? request.name : ''
  if (!NAME_PATTERN.test(name)) {
    return {
      ok: false,
      code: 'name-invalid',
      directory,
      output: `"${name}" is not a valid npm package name (lowercase, optional @scope/, no spaces)`,
    }
  }

  // The title lands in JSON metadata, all eight locale labels and the README: it is a
  // display string, not free text. Refuse overlong values (a multi-megabyte title used
  // to be written into every generated file) and line breaks/control characters that
  // would corrupt a single-line field or smuggle terminal control sequences.
  const rawTitle = request?.title
  let title: string | undefined
  if (rawTitle !== undefined) {
    if (typeof rawTitle !== 'string') {
      return { ok: false, code: TITLE_REFUSED, directory, output: 'title must be a string' }
    }
    if (titleHasControl(rawTitle)) {
      return { ok: false, code: TITLE_REFUSED, directory, output: 'title must not contain line breaks or control characters' }
    }
    const trimmed = rawTitle.trim()
    if (trimmed.length > 0) {
      if (!validTitle(trimmed)) {
        return { ok: false, code: TITLE_REFUSED, directory, output: `title is too long (${trimmed.length} > ${TITLE_MAX} characters)` }
      }
      title = trimmed
    }
  }

  const script = resolve(packageRoot, 'scripts', 'scaffold.mjs')
  const args = [script, directory, '--name', name]
  if (title !== undefined) args.push('--title', title)
  if (request?.hostOnly === true) args.push('--host-only')

  const outcome = await runGenerator(packageRoot, args)
  return { ok: outcome.ok, directory, output: outcome.output }
}
