#!/usr/bin/env node
/**
 * Point this package's platform dependencies at one DSH line, then run the checks.
 *
 * This package pins the platform packages it compiles against (`@deepseek-ai/dsh-*`
 * devDependencies) because that is the release line it was written for. That pin is
 * also its blind spot: when the next line ships, nothing here notices until someone
 * installs it by hand. This script is the reproducible way to ask the question.
 *
 *   node scripts/compat.mjs --dsh next
 *   node scripts/compat.mjs --dsh alpha --dry-run
 *   node scripts/compat.mjs --reset
 *
 * `--dsh` accepts a published dist-tag (`next`, `alpha`, `latest`) or an exact
 * version; tag resolution asks the registry, so a leg always tests what a user would
 * get today. The cordis range is **not** guessed: each DSH package declares the
 * cordis version it was built against as a peer dependency, and mixing lines across
 * that boundary is exactly the failure this matrix exists to catch. `--cordis`
 * overrides it when you are deliberately probing a mixed tree.
 *
 * A moving tag is allowed to point at a release that is not installable yet: a
 * dist-tag can be created before the tarball appears, or before every platform package
 * is published. That is "upstream version unavailable", not a compatibility failure of
 * this code. `--probe <tag>...` asks the same question without touching
 * `package.json` and prints whether each leg is available; the CI matrix runs it first
 * and skips an unavailable `next`/`alpha` job with a notice instead of turning the
 * matrix red. The `pinned` leg never goes through the probe: it is an exact version
 * and must really run (and really fail) on every run.
 *
 * It rewrites `package.json` in place — run it in a scratch copy, or let CI do it in
 * a throwaway checkout. `--reset` restores the committed values with git.
 */
import { execFile } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const ROOT = resolve(import.meta.dirname, '..')
const PACKAGE = resolve(ROOT, 'package.json')

/** Packages that follow the DSH release line: every `@deepseek-ai/dsh-*` devDependency. */
const DSH_PACKAGES = Object.keys(
  JSON.parse(readFileSync(PACKAGE, 'utf8')).devDependencies ?? {},
).filter((name) => name.startsWith('@deepseek-ai/dsh-')).sort()

const CORDIS = '@deepseek-ai/cordis'

/** npm output is small; a guard keeps a pathological response from buffering forever. */
const MAX_BUFFER = 1024 * 1024

const USAGE = `Usage:
  node scripts/compat.mjs --dsh <tag|version> [--cordis <tag|version|range>] [--dry-run]
  node scripts/compat.mjs --probe <tag> [<tag>...]
  node scripts/compat.mjs --reset`

/**
 * The upstream release a moving leg points at does not exist (yet): the dist-tag is
 * missing, the platform packages disagree on it, the version is not published, or the
 * registry could not be reached. CI reports this as a skipped leg, not a failure.
 */
class UpstreamUnavailableError extends Error {
  constructor(message) {
    super(message)
    this.name = 'UpstreamUnavailableError'
  }
}

/** Parse flags and positionals (`--probe` is the only mode taking positionals). */
function parseArgs(argv) {
  const options = { reset: false, dryRun: false, probe: false, legs: [] }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--reset') { options.reset = true; continue }
    if (token === '--dry-run') { options.dryRun = true; continue }
    if (token === '--probe') { options.probe = true; continue }
    if (token === '--dsh') { options.dsh = argv[++index]; continue }
    if (token === '--cordis') { options.cordis = argv[++index]; continue }
    if (token === '--help' || token === '-h') { options.help = true; continue }
    if (options.probe && !token.startsWith('-')) { options.legs.push(token); continue }
    throw new Error(`unknown argument: ${token}`)
  }
  return options
}

/** First useful description line of an npm failure, without npm's `npm error` prefix. */
function errorText(error) {
  const text = [error?.stderr, error?.stdout, error?.message]
    .filter((part) => typeof part === 'string' && part.length > 0)
    .join('\n')
    .trim()
  const lines = text.split(/\r?\n/u)
    .map((entry) => entry.replace(/^npm (?:error|ERR!)\s*/u, '').trim())
    .filter((entry) => entry.length > 0)
  // `npm error code E404` only names the class; prefer the line that says what failed.
  return lines.find((entry) => !/^code\s+\S+$/u.test(entry)) ?? lines[0] ?? 'unknown npm error'
}

/**
 * Whether an npm failure means "the registry cannot serve this ref" rather than "the
 * package exists but its contract is wrong". The former skips a moving leg; the
 * latter must stay red so a real upstream break is never hidden.
 */
function isUnavailable(error) {
  const text = [error?.stderr, error?.stdout, error?.message]
    .filter((part) => typeof part === 'string')
    .join('\n')
  return /(?:E404|404 Not Found|No matching version|is not in this registry|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ECONNABORTED|network|socket hang up|fetch failed)/iu.test(text)
}

/** An exact version or range is used as given; only bare tags need a registry lookup. */
function isExact(specifier) {
  return /[\d~^><]/u.test(specifier)
}

/** Read one package's dist-tags, mapping an unreachable/absent package to "unavailable". */
async function viewTags(pkg) {
  let stdout
  try {
    ({ stdout } = await run('npm', ['view', pkg, 'dist-tags', '--json'], { maxBuffer: MAX_BUFFER }))
  } catch (error) {
    if (isUnavailable(error)) throw new UpstreamUnavailableError(`cannot read dist-tags for ${pkg}: ${errorText(error)}`)
    throw new Error(`npm view ${pkg} dist-tags failed: ${errorText(error)}`)
  }
  let tags
  try {
    tags = JSON.parse(stdout)
  } catch {
    throw new Error(`npm view ${pkg} dist-tags returned invalid JSON`)
  }
  return tags !== null && typeof tags === 'object' ? tags : {}
}

/**
 * Resolve a dist-tag or exact version to a concrete published version.
 * @param pkg - package to ask.
 * @param specifier - exact version/range or bare dist-tag.
 * @returns the version string.
 */
async function resolveVersion(pkg, specifier) {
  if (isExact(specifier)) return specifier
  const tags = await viewTags(pkg)
  const version = tags[specifier]
  if (typeof version !== 'string') {
    throw new Error(`${pkg} has no "${specifier}" dist-tag (available: ${Object.keys(tags).join(', ') || 'none'})`)
  }
  return version
}

/**
 * Confirm one platform package really serves a version. A dist-tag can name a version
 * before its tarball is published; treating that as "available" would turn the leg red
 * inside `pnpm install` instead of skipping it with a reason.
 * @param pkg - platform package.
 * @param version - resolved version.
 */
async function assertPublished(pkg, version) {
  let stdout
  try {
    ({ stdout } = await run('npm', ['view', `${pkg}@${version}`, 'version', '--json'], { maxBuffer: MAX_BUFFER }))
  } catch (error) {
    if (isUnavailable(error)) throw new UpstreamUnavailableError(`${pkg}@${version} is not published yet: ${errorText(error)}`)
    throw new Error(`npm view ${pkg}@${version} version failed: ${errorText(error)}`)
  }
  if (typeof stdout !== 'string' || stdout.trim().length === 0) {
    throw new UpstreamUnavailableError(`${pkg}@${version} is not published yet: the registry returned no version`)
  }
}

/**
 * The cordis range a DSH package declares as its peer dependency.
 *
 * A 404 here means the version the tag named is not published yet (or its metadata is
 * missing): that is unavailable upstream. A version that exists but declares no cordis
 * peer is an upstream contract break and throws a plain error (red).
 * @param version - DSH platform version.
 * @returns the declared cordis peer range.
 */
async function resolveCordisPeer(version) {
  let stdout
  try {
    ({ stdout } = await run('npm', ['view', `${DSH_PACKAGES[0]}@${version}`, 'peerDependencies', '--json'], { maxBuffer: MAX_BUFFER }))
  } catch (error) {
    if (isUnavailable(error)) {
      throw new UpstreamUnavailableError(`${DSH_PACKAGES[0]}@${version} is not published yet: ${errorText(error)}`)
    }
    throw new Error(`npm view ${DSH_PACKAGES[0]}@${version} peerDependencies failed: ${errorText(error)}`)
  }
  let peers
  try {
    peers = JSON.parse(stdout)
  } catch {
    peers = undefined
  }
  const range = peers?.[CORDIS]
  if (typeof range !== 'string' || range.length === 0) {
    throw new Error(`${DSH_PACKAGES[0]}@${version} declares no cordis peer dependency`)
  }
  return range
}

/**
 * Resolve one leg to the version and cordis range it would pin.
 *
 * Exact versions (the pinned leg) only resolve their cordis peer: they are never
 * skipped. A bare tag must exist on every platform package, agree on a version,
 * and that version must have readable peer metadata; otherwise the upstream release
 * is unavailable and the leg may be skipped.
 * @param specifier - exact version or dist-tag.
 * @returns `{ version, cordis }`.
 */
async function resolveLeg(specifier) {
  if (isExact(specifier)) {
    return { version: specifier, cordis: await resolveCordisPeer(specifier) }
  }
  const versions = new Map()
  for (const pkg of DSH_PACKAGES) {
    const tags = await viewTags(pkg)
    const version = tags[specifier]
    if (typeof version !== 'string' || version.length === 0) {
      throw new UpstreamUnavailableError(`${pkg} has no "${specifier}" dist-tag (available: ${Object.keys(tags).join(', ') || 'none'})`)
    }
    versions.set(pkg, version)
  }
  const distinct = new Set(versions.values())
  if (distinct.size !== 1) {
    const listing = [...versions].map(([pkg, version]) => `${pkg}@${version}`).join(', ')
    throw new UpstreamUnavailableError(`the "${specifier}" tag points at different versions: ${listing}`)
  }
  const version = [...distinct][0]
  // The first package's peer lookup below proves its version exists; the other two
  // need their own check, because a tag can be set before every package is published.
  for (const pkg of DSH_PACKAGES.slice(1)) await assertPublished(pkg, version)
  const cordis = await resolveCordisPeer(version)
  return { version, cordis }
}

/**
 * Append one `key=value` line to `$GITHUB_OUTPUT` when GitHub Actions runs the script.
 * @param key - output name (a probe leg).
 * @param value - output value.
 */
function setOutput(key, value) {
  if (typeof process.env.GITHUB_OUTPUT === 'string' && process.env.GITHUB_OUTPUT.length > 0) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`)
  }
}

/** Emit a GitHub notice so a skipped leg's reason is visible in the run summary. */
function notice(message) {
  if (process.env.GITHUB_ACTIONS !== 'true') return
  const escaped = message.replace(/%/gu, '%25').replace(/\r/gu, '%0D').replace(/\n/gu, '%0A')
  console.log(`::notice title=compat leg skipped::${escaped}`)
}

/**
 * Probe moving legs without writing `package.json` or failing on an unavailable
 * upstream release. Available legs emit `key=true`; unavailable legs emit `key=false`
 * and print the reason (as a notice in Actions). A real contract break still throws.
 * @param specs - dist-tags to probe, e.g. `next`, `alpha`.
 */
async function probeLegs(specs) {
  for (const spec of specs) {
    const key = spec.replace(/[^A-Za-z0-9_-]/gu, '_')
    try {
      const leg = await resolveLeg(spec)
      console.log(`probe ${spec}: available (dsh ${leg.version}, cordis ${leg.cordis})`)
      setOutput(key, 'true')
    } catch (error) {
      if (!(error instanceof UpstreamUnavailableError)) throw error
      console.log(`probe ${spec}: unavailable — ${error.message}`)
      notice(`dsh ${spec} skipped: ${error.message}`)
      setOutput(key, 'false')
    }
  }
}

/** Print where every platform dependency currently points. */
function report(manifest, label, source) {
  const rows = [
    ...DSH_PACKAGES.map((name) => [name, manifest.devDependencies?.[name] ?? '-']),
    [`${CORDIS} (dev)`, manifest.devDependencies?.[CORDIS] ?? '-'],
    [`${CORDIS} (peer)`, manifest.peerDependencies?.[CORDIS] ?? '-'],
  ]
  console.log(`${label}:`)
  for (const [name, version] of rows) console.log(`  ${name} ${version}`)
  if (source !== undefined) console.log(`  cordis source: ${source}`)
}

/** Entry point. */
async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }

  if (options.probe) {
    if (options.legs.length === 0) throw new Error('--probe needs at least one leg (for example: --probe next alpha)')
    await probeLegs(options.legs)
    return
  }

  if (options.reset) {
    await run('git', ['checkout', '--', 'package.json'], { cwd: ROOT })
    report(JSON.parse(await readFile(PACKAGE, 'utf8')), 'restored')
    return
  }

  if (options.dsh === undefined) throw new Error('--dsh <tag|version> is required (or pass --reset)')

  const manifest = JSON.parse(await readFile(PACKAGE, 'utf8'))
  const leg = await resolveLeg(options.dsh)
  const dsh = leg.version
  const cordis = options.cordis === undefined
    ? leg.cordis
    : await resolveVersion(CORDIS, options.cordis)

  for (const name of DSH_PACKAGES) manifest.devDependencies[name] = dsh
  manifest.devDependencies[CORDIS] = cordis
  // The peer range has to admit the leg, otherwise pnpm refuses the tree it is being
  // asked to test. A published release decides its own range; this is CI.
  manifest.peerDependencies[CORDIS] = cordis

  report(manifest, `leg: dsh ${options.dsh}${options.dsh === dsh ? '' : ` → ${dsh}`}`,
    options.cordis === undefined ? 'from the DSH package peer range' : '--cordis override')

  if (options.dryRun) {
    console.log('  (dry run: package.json unchanged)')
    return
  }
  await writeFile(PACKAGE, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log('  package.json updated; next: pnpm install --no-frozen-lockfile && pnpm typecheck && pnpm build && pnpm test')
}

main().catch((error) => {
  console.error(`compat failed: ${error.message}`)
  process.exit(1)
})
