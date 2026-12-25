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
 * The path helpers are exported because the install pipeline (`host/install.ts`) has to
 * apply exactly the same `~` expansion and boundary rules to the directory it installs.
 * The launcher's `profileContext` supplies the active profile's `dir` and `home`
 * ({@link ProfileRoots}); `DSH_HOME` and `DSH_PROFILE_DIR` remain the fallback for
 * contexts without one.
 *
 * @module @jiyr0119/dsh-plugin-starter/host/scaffold
 */
import { execFile } from 'node:child_process'
import type { ExecFileOptionsWithStringEncoding } from 'node:child_process'
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, resolve, sep } from 'node:path'
import type { ScaffoldRequest, ScaffoldResult } from '../shared'
import { PLUGIN_TEMPLATES, TITLE_MAX, titleHasControl, validTitle } from '../shared'
import type { PluginTemplate } from '../shared'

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

/** Why a requested template id was refused, as a stable code the panel localizes. */
const TEMPLATE_REFUSED = 'template-invalid'

/**
 * Expand the one path form the panel offers, then make it absolute.
 * @param directory - raw target from the request.
 * @returns an absolute target path.
 */
export function normalizeDirectory(directory: string): string {
  if (directory === '~') return homedir()
  if (directory.startsWith('~/') || directory.startsWith('~\\')) return resolve(homedir(), directory.slice(2))
  return resolve(directory)
}

/**
 * True when `child` is `parent` or sits underneath it. Both paths must already be
 * absolute; the comparison is a plain prefix check, so callers canonicalise first.
 * @param parent - containing root directory.
 * @param child - candidate path.
 * @returns whether `child` is `parent` or lies inside it.
 */
export function within(parent: string, child: string): boolean {
  return child === parent || child.startsWith(`${parent}${sep}`)
}

/**
 * Resolve a path with every existing ancestor's real path: `/tmp` and `/private/tmp`
 * are the same directory on macOS, and a symlinked parent must not hide the target
 * from the allow-list checks. The non-existing tail is appended verbatim.
 * @param path - absolute or relative path.
 * @returns the canonical absolute path.
 */
export function canonicalPath(path: string): string {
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

/** A root the Host refuses to write a generated plugin into or install one from. */
export type ProtectedRoot = 'package' | 'dsh-home' | 'profile'

/**
 * The active profile's roots as the launcher knows them, mirroring the `dir` and `home`
 * fields of `ProfileContext` in `@deepseek-ai/dsh-app-boot`. A custom launcher may keep
 * the profile outside `~/.dsh` and may point the DSH home somewhere else entirely, so
 * the launcher's values are authoritative; absent fields fall back to the
 * `DSH_HOME` / `DSH_PROFILE_DIR` environment variables and the default `~/.dsh`.
 */
export interface ProfileRoots {
  /** Directory of the active profile (`profileContext.dir`). */
  readonly dir?: string
  /** DSH home that holds the profiles (`profileContext.home`). */
  readonly home?: string
}

/**
 * The first non-empty string among candidates, preferring the first (launcher value)
 * over the later one (environment fallback).
 * @param candidates - preferred value first, fallback second.
 * @returns the chosen string, or undefined when none is a non-empty string.
 */
function nonEmpty(...candidates: readonly (string | undefined)[]): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) return candidate
  }
  return undefined
}

/**
 * Which protected root a canonical target falls in: the running package (writing there
 * would overwrite the template), `~/.dsh` or the active DSH home (the profiles and their
 * installed copies), or the active profile directory. The active home and profile come
 * from the launcher (`profile.dir` / `profile.home`), with `DSH_HOME` and
 * `DSH_PROFILE_DIR` as the fallback when the launcher supplies none. Every root is
 * canonicalised, so a symlink cannot point a harmless-looking path into one of them.
 * @param packageRoot - directory of the running package that owns the generator.
 * @param target - canonical absolute target directory.
 * @param profile - active profile roots from the launcher's `profileContext`; absent
 *   fields fall back to the environment.
 * @returns the protected root, or undefined when the target is outside every root.
 */
export function protectedRoot(packageRoot: string, target: string, profile?: ProfileRoots): ProtectedRoot | undefined {
  // Never touch the template's own installed copy.
  if (within(canonicalPath(packageRoot), target)) return 'package'

  // `~/.dsh` holds the default profiles and their installed copies; the launcher's DSH
  // home may be somewhere else entirely, so the default and the active home are both
  // checked. The launcher's `home` wins over the environment, which is the fallback.
  const home = canonicalPath(homedir())
  const defaultHome = canonicalPath(resolve(home, '.dsh'))
  const rawHome = nonEmpty(profile?.home, process.env.DSH_HOME)
  if (within(defaultHome, target)) return 'dsh-home'
  if (rawHome !== undefined && within(canonicalPath(normalizeDirectory(rawHome)), target)) return 'dsh-home'

  // The profile the running Host actually uses; normally under the DSH home, but a
  // custom launcher may place it anywhere. The launcher's `dir` wins over the env var.
  const rawProfile = nonEmpty(profile?.dir, process.env.DSH_PROFILE_DIR)
  if (rawProfile !== undefined && within(canonicalPath(normalizeDirectory(rawProfile)), target)) {
    return 'profile'
  }
  return undefined
}

/**
 * Whether a value is an npm-acceptable package name: lowercase letters, digits, `.`,
 * `_`, `-`, and an optional `@scope/` prefix, with no leading `.` or `_`. This is the
 * same rule the generator enforces and the install pipeline re-checks before spawning.
 * @param name - candidate package name.
 * @returns true when the name is well formed.
 */
export function isValidPackageName(name: string): boolean {
  return NAME_PATTERN.test(name)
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
 * `~/.dsh`, the active DSH home and the active profile root, the package that owns the
 * generator, a file, and an existing non-empty directory. The check uses real paths, so
 * a symlink cannot point the write at one of those roots while looking like a harmless
 * temp directory.
 *
 * @param packageRoot - the installed package that owns the generator.
 * @param raw - the target directory as typed in the panel.
 * @param profile - active profile roots from the launcher's `profileContext`.
 * @returns the absolute target, or the refusal to report.
 */
function resolveTarget(packageRoot: string, raw: string, profile?: ProfileRoots): { directory: string, refusal?: DirectoryRefusal } {
  const directory = normalizeDirectory(raw)
  const target = canonicalPath(directory)
  const refuse = (output: string): { directory: string, refusal: DirectoryRefusal } => ({
    directory,
    refusal: { code: DIRECTORY_REFUSED, directory, output },
  })

  // Never write inside the template's own installed copy, `~/.dsh`, the active DSH home
  // or the active profile: all hold state the harness itself reads and writes.
  const blocked = protectedRoot(packageRoot, target, profile)
  if (blocked === 'package') {
    return refuse('target directory is outside the allowed roots: choose an empty directory outside this package')
  }
  if (blocked !== undefined) {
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
 * Template selection is resolved here, not left to the generator: an explicit
 * `request.template` wins over the legacy `request.hostOnly` flag, and an unknown
 * template id is refused with `code: 'template-invalid'` before anything is spawned.
 * The resolved id is always passed on as `--template <id>` (`full`, `host-only`,
 * `command`, `tool` or `panel`); the accepted ids are the shared
 * `PLUGIN_TEMPLATES` list, so the refusal message names every current template.
 *
 * @param packageRoot - absolute package root that owns the bundled generator.
 * @param request - `{ name, directory, title?, hostOnly?, template? }` from the panel;
 *   an explicit `template` wins over the legacy `hostOnly` flag.
 * @param profile - active profile roots from the launcher's `profileContext`; the
 *   boundary check falls back to `DSH_HOME` / `DSH_PROFILE_DIR` when absent.
 * @returns the generator outcome; never rejects.
 */
export async function runScaffold(packageRoot: string, request: ScaffoldRequest, profile?: ProfileRoots): Promise<ScaffoldResult> {
  const rawDirectory = typeof request?.directory === 'string' ? request.directory : ''
  if (rawDirectory.trim().length === 0) {
    return { ok: false, directory: rawDirectory, output: 'a target directory is required' }
  }
  const target = resolveTarget(packageRoot, rawDirectory, profile)
  if (target.refusal !== undefined) {
    return { ok: false, ...target.refusal }
  }
  const { directory } = target

  const name = typeof request?.name === 'string' ? request.name : ''
  if (!isValidPackageName(name)) {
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

  // `template` takes precedence over the legacy `hostOnly` flag; omitting both keeps the
  // historical behavior (full, or host-only when the flag is set).
  let template: PluginTemplate
  const requested = request?.template
  if (requested === undefined) {
    template = request?.hostOnly === true ? 'host-only' : 'full'
  } else if (typeof requested === 'string' && (PLUGIN_TEMPLATES as readonly string[]).includes(requested)) {
    template = requested as PluginTemplate
  } else {
    return {
      ok: false,
      code: TEMPLATE_REFUSED,
      directory,
      output: `"${String(requested)}" is not a valid template (expected one of: ${PLUGIN_TEMPLATES.join(', ')})`,
    }
  }

  const script = resolve(packageRoot, 'scripts', 'scaffold.mjs')
  const args = [script, directory, '--name', name, '--template', template]
  if (title !== undefined) args.push('--title', title)

  const outcome = await runGenerator(packageRoot, args)
  return { ok: outcome.ok, directory, output: outcome.output }
}
