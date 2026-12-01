#!/usr/bin/env node
/**
 * Point this package's platform dependencies at one DSH line, then run the checks.
 *
 * The starter pins the platform packages it compiles against (`0.2.2-rc.5`) because
 * that is the release line it was written for. That pin is also its blind spot: when
 * the next line ships, nothing here notices until someone installs it by hand. This
 * script is the reproducible way to ask the question.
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
 * It rewrites `package.json` in place — run it in a scratch copy, or let CI do it in
 * a throwaway checkout. `--reset` restores the committed values with git.
 */
import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const ROOT = resolve(import.meta.dirname, '..')
const PACKAGE = resolve(ROOT, 'package.json')

/** Packages that follow the DSH release line. */
const DSH_PACKAGES = [
  '@deepseek-ai/dsh-typert-protocol',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-client-ui-commands',
]

const CORDIS = '@deepseek-ai/cordis'

/** Parse `--flag value` pairs. */
function parseArgs(argv) {
  const options = { reset: false, dryRun: false }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--reset') { options.reset = true; continue }
    if (token === '--dry-run') { options.dryRun = true; continue }
    if (token === '--dsh') { options.dsh = argv[++index]; continue }
    if (token === '--cordis') { options.cordis = argv[++index]; continue }
    if (token === '--help' || token === '-h') { options.help = true; continue }
    throw new Error(`unknown argument: ${token}`)
  }
  return options
}

/** Resolve a dist-tag or exact version to a concrete published version. */
async function resolveVersion(pkg, specifier) {
  // An exact version or a range is used as given; only bare tags are resolved.
  if (/[\d~^><]/u.test(specifier)) return specifier
  const { stdout } = await run('npm', ['view', pkg, 'dist-tags', '--json'])
  const tags = JSON.parse(stdout)
  const version = tags[specifier]
  if (typeof version !== 'string') {
    throw new Error(`${pkg} has no "${specifier}" dist-tag (available: ${Object.keys(tags).join(', ')})`)
  }
  return version
}

/** The cordis range a DSH package declares as its peer dependency. */
async function resolveCordisPeer(version) {
  const { stdout } = await run('npm', ['view', `${DSH_PACKAGES[0]}@${version}`, 'peerDependencies', '--json'])
  const peers = JSON.parse(stdout)
  const range = peers?.[CORDIS]
  if (typeof range !== 'string') throw new Error(`${DSH_PACKAGES[0]}@${version} declares no cordis peer dependency`)
  return range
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
    console.log('Usage: node scripts/compat.mjs --dsh <tag|version> [--cordis <tag|version|range>] [--dry-run] | --reset')
    return
  }

  if (options.reset) {
    await run('git', ['checkout', '--', 'package.json'], { cwd: ROOT })
    report(JSON.parse(await readFile(PACKAGE, 'utf8')), 'restored')
    return
  }

  if (options.dsh === undefined) throw new Error('--dsh <tag|version> is required (or pass --reset)')

  const manifest = JSON.parse(await readFile(PACKAGE, 'utf8'))
  const dsh = await resolveVersion(DSH_PACKAGES[0], options.dsh)
  const cordis = options.cordis === undefined
    ? await resolveCordisPeer(dsh)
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
