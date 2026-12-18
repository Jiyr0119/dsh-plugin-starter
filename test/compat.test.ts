/**
 * The compatibility matrix script, exercised without the network.
 *
 * A stand-in `npm` on `PATH` answers the few `npm view` calls `compat.mjs` makes from a
 * JSON fixture, so these cases pin the behaviour that used to turn the matrix red on an
 * upstream release that did not exist yet: a missing tag, a tag whose version is not
 * published, packages that disagree on the tag, or an unreachable registry all probe as
 * unavailable (`<leg>=false`) and let CI skip that leg, while the pinned exact version
 * still resolves for real and still fails red when it cannot.
 */
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const root = process.cwd()
const script = resolve(root, 'scripts/compat.mjs')
const bases: string[] = []

afterEach(() => {
  for (const dir of bases.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const PACKAGES = [
  '@deepseek-ai/dsh-typert-protocol',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-client-ui-commands',
] as const

interface Fixture {
  /** `dist-tags` per package name; a missing package or tag answers E404. */
  readonly tags?: Record<string, Record<string, string>>
  /** Published `pkg@version` entries; a missing entry answers E404. */
  readonly published?: Record<string, string>
  /** `peerDependencies` per `pkg@version`; a missing entry answers E404. */
  readonly peers?: Record<string, Record<string, string>>
  /** Simulate an unreachable registry for every call. */
  readonly network?: boolean
}

/**
 * Stand-in `npm` written as CommonJS so a file literally named `npm` runs on any Node
 * without a `package.json`. It echoes JSON for the three `view` fields compat.mjs uses.
 */
const FAKE_NPM = `#!/usr/bin/env node
const { readFileSync } = require('node:fs')
const fixture = JSON.parse(readFileSync(process.env.COMPAT_TEST_FIXTURE, 'utf8'))
const args = process.argv.slice(2)
function fail(message, code) {
  console.error('npm error code ' + code)
  console.error('npm error ' + message)
  process.exit(1)
}
if (args[0] !== 'view') fail('unsupported npm command: ' + args.join(' '), 'EINVAL')
const spec = args[1]
const field = args[2]
if (fixture.network === true) fail('network request failed: ENOTFOUND registry.npmjs.org', 'ENOTFOUND')
if (field === 'dist-tags') {
  const value = fixture.tags && fixture.tags[spec]
  if (value === undefined) fail('404 Not Found - ' + spec + ' is not in this registry.', 'E404')
  process.stdout.write(JSON.stringify(value))
  process.exit(0)
}
if (field === 'version') {
  const value = fixture.published && fixture.published[spec]
  if (value === undefined) fail('404 Not Found - ' + spec + ' is not in this registry.', 'E404')
  process.stdout.write(JSON.stringify(value))
  process.exit(0)
}
if (field === 'peerDependencies') {
  const value = fixture.peers && fixture.peers[spec]
  if (value === undefined) fail('404 Not Found - ' + spec + ' is not in this registry.', 'E404')
  process.stdout.write(JSON.stringify(value))
  process.exit(0)
}
fail('unsupported view field: ' + field, 'EINVAL')
`

interface RunResult {
  readonly status: number | null
  readonly stdout: string
  readonly stderr: string
  readonly outputs: Record<string, string>
}

/** Run the script with a fake `npm` first on PATH and a throwaway `$GITHUB_OUTPUT`. */
function runCompat(
  target: string,
  args: readonly string[],
  fixture: Fixture,
  options: { cwd?: string, actions?: boolean } = {},
): RunResult {
  const base = mkdtempSync(join(tmpdir(), 'dsh-compat-run-'))
  bases.push(base)
  const bin = join(base, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'npm'), FAKE_NPM)
  chmodSync(join(bin, 'npm'), 0o755)
  const fixturePath = join(base, 'fixture.json')
  writeFileSync(fixturePath, JSON.stringify(fixture))
  const outputPath = join(base, 'github-output')
  writeFileSync(outputPath, '')

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    COMPAT_TEST_FIXTURE: fixturePath,
    GITHUB_OUTPUT: outputPath,
  }
  if (options.actions === true) env.GITHUB_ACTIONS = 'true'
  else delete env.GITHUB_ACTIONS

  const result = spawnSync(process.execPath, [target, ...args], { cwd: options.cwd ?? root, env, encoding: 'utf8' })
  const outputs: Record<string, string> = {}
  for (const line of readFileSync(outputPath, 'utf8').split('\n')) {
    if (line.length === 0) continue
    const at = line.indexOf('=')
    outputs[line.slice(0, at)] = line.slice(at + 1)
  }
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', outputs }
}

/** Dist-tags for every platform package, with the moving tags this fixture carries. */
function tagsFor(moving: { next?: string, alpha?: string }): Record<string, Record<string, string>> {
  return Object.fromEntries(PACKAGES.map((name) => [name, { latest: '0.1.0-rc.6', ...moving }]))
}

/** Every platform package serves `version`. */
function publishedFor(version: string): Record<string, string> {
  return Object.fromEntries(PACKAGES.map((name) => [`${name}@${version}`, version]))
}

/** The first platform package's peer declaration for `version`. */
function peersFor(version: string, cordis = '~4.2.1'): Record<string, Record<string, string>> {
  return { [`${PACKAGES[0]}@${version}`]: { '@deepseek-ai/cordis': cordis } }
}

/** A fully published moving leg. */
function available(version: string, cordis = '~4.2.1'): Fixture {
  return { tags: tagsFor({ next: version, alpha: version }), published: publishedFor(version), peers: peersFor(version, cordis) }
}

describe('compat --probe', () => {
  it('marks a published moving leg available and does not touch package.json', () => {
    const before = readFileSync(join(root, 'package.json'), 'utf8')
    const result = runCompat(script, ['--probe', 'next'], available('0.3.0-rc.4'))
    const after = readFileSync(join(root, 'package.json'), 'utf8')

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('probe next: available')
    expect(result.stdout).toContain('0.3.0-rc.4')
    expect(result.outputs.next).toBe('true')
    expect(after).toBe(before)
  }, 20_000)

  it('skips a leg whose dist-tag does not exist, with a notice naming the reason', () => {
    const fixture: Fixture = {
      tags: tagsFor({ alpha: '0.3.0-alpha.1' }),
      published: publishedFor('0.3.0-alpha.1'),
      peers: peersFor('0.3.0-alpha.1'),
    }
    const result = runCompat(script, ['--probe', 'next', 'alpha'], fixture, { actions: true })

    expect(result.status).toBe(0)
    expect(result.outputs.next).toBe('false')
    expect(result.outputs.alpha).toBe('true')
    expect(result.stdout).toContain('probe next: unavailable')
    expect(result.stdout).toContain('has no "next" dist-tag')
    expect(result.stdout).toContain('::notice title=compat leg skipped::')
  }, 20_000)

  it('skips a leg when the tag names a version that is not published yet', () => {
    // The tag exists on every package, but only the alpha release has tarballs —
    // exactly the 0.3.0-rc.4 situation that used to fail the next leg red.
    const fixture: Fixture = {
      tags: tagsFor({ next: '0.3.0-rc.4', alpha: '0.3.0-alpha.1' }),
      published: publishedFor('0.3.0-alpha.1'),
      peers: peersFor('0.3.0-rc.4'),
    }
    const result = runCompat(script, ['--probe', 'next'], fixture)

    expect(result.status).toBe(0)
    expect(result.outputs.next).toBe('false')
    expect(result.stdout).toContain('probe next: unavailable')
    expect(result.stdout).toMatch(/not published yet/u)
  }, 20_000)

  it('skips a leg when the platform packages disagree on the tag', () => {
    const fixture: Fixture = {
      tags: {
        [PACKAGES[0]]: { next: '0.3.0-rc.4' },
        [PACKAGES[1]]: { next: '0.3.0-rc.3' },
        [PACKAGES[2]]: { next: '0.3.0-rc.4' },
      },
      published: publishedFor('0.3.0-rc.4'),
      peers: peersFor('0.3.0-rc.4'),
    }
    const result = runCompat(script, ['--probe', 'next'], fixture)

    expect(result.status).toBe(0)
    expect(result.outputs.next).toBe('false')
    expect(result.stdout).toContain('different versions')
  }, 20_000)

  it('treats an unreachable registry as an unavailable leg, not a red probe', () => {
    const result = runCompat(script, ['--probe', 'next'], { network: true })

    expect(result.status).toBe(0)
    expect(result.outputs.next).toBe('false')
    expect(result.stdout).toContain('probe next: unavailable')
    expect(result.stdout).toContain('ENOTFOUND')
  }, 20_000)

  it('still fails the probe when the release exists but breaks its cordis peer contract', () => {
    // A published version with no cordis peer is a real upstream change, not an
    // unavailable release: it must not be silently skipped.
    const fixture: Fixture = {
      tags: tagsFor({ next: '0.3.0-rc.4' }),
      published: publishedFor('0.3.0-rc.4'),
      peers: { [`${PACKAGES[0]}@0.3.0-rc.4`]: { 'some-other-peer': '1.0.0' } },
    }
    const result = runCompat(script, ['--probe', 'next'], fixture)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('compat failed')
    expect(result.stderr).toContain('declares no cordis peer dependency')
    expect(result.outputs.next).toBeUndefined()
  }, 20_000)
})

describe('compat legs', () => {
  it('resolves the pinned exact version from the DSH peer range, without any dist-tag', () => {
    const fixture: Fixture = {
      peers: { [`${PACKAGES[0]}@0.3.0-rc.2`]: { '@deepseek-ai/cordis': '~4.2.0' } },
    }
    const result = runCompat(script, ['--dsh', '0.3.0-rc.2', '--dry-run'], fixture)

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('@deepseek-ai/dsh-typert-protocol 0.3.0-rc.2')
    expect(result.stdout).toContain('@deepseek-ai/cordis (dev) ~4.2.0')
    expect(result.stdout).toContain('from the DSH package peer range')
    expect(result.stdout).toContain('dry run: package.json unchanged')
  }, 20_000)

  it('keeps the pinned leg red when its version cannot be resolved', () => {
    const before = readFileSync(join(root, 'package.json'), 'utf8')
    const result = runCompat(script, ['--dsh', '0.3.0-rc.2', '--dry-run'], {})

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('compat failed')
    expect(result.stderr).toContain('0.3.0-rc.2')
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(before)
  }, 20_000)

  it('resolves a moving leg and rewrites the manifest in the target checkout', () => {
    // Copy the script into a throwaway package so the real package.json is never written.
    const dir = mkdtempSync(join(tmpdir(), 'dsh-compat-project-'))
    bases.push(dir)
    mkdirSync(join(dir, 'scripts'))
    copyFileSync(script, join(dir, 'scripts', 'compat.mjs'))
    const manifestPath = join(dir, 'package.json')
    writeFileSync(manifestPath, `${JSON.stringify({
      name: 'compat-probe',
      version: '0.0.0',
      devDependencies: {
        [PACKAGES[0]]: '0.3.0-rc.2',
        [PACKAGES[1]]: '0.3.0-rc.2',
        [PACKAGES[2]]: '0.3.0-rc.2',
        '@deepseek-ai/cordis': '~4.2.0',
      },
      peerDependencies: { '@deepseek-ai/cordis': '~4.2.0' },
    }, null, 2)}\n`)

    const result = runCompat(join(dir, 'scripts', 'compat.mjs'), ['--dsh', 'next'], available('0.3.0-rc.4', '~4.2.1'), { cwd: dir })

    expect(result.status).toBe(0)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      devDependencies: Record<string, string>
      peerDependencies: Record<string, string>
    }
    for (const name of PACKAGES) expect(manifest.devDependencies[name]).toBe('0.3.0-rc.4')
    expect(manifest.devDependencies['@deepseek-ai/cordis']).toBe('~4.2.1')
    expect(manifest.peerDependencies['@deepseek-ai/cordis']).toBe('~4.2.1')
  }, 20_000)

  it('does not rewrite the manifest when the moving leg is unavailable', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-compat-project-'))
    bases.push(dir)
    mkdirSync(join(dir, 'scripts'))
    copyFileSync(script, join(dir, 'scripts', 'compat.mjs'))
    const manifestPath = join(dir, 'package.json')
    const before = `${JSON.stringify({ name: 'compat-probe', devDependencies: { [PACKAGES[0]]: '0.3.0-rc.2' } }, null, 2)}\n`
    writeFileSync(manifestPath, before)

    const result = runCompat(join(dir, 'scripts', 'compat.mjs'), ['--dsh', 'next'], { tags: tagsFor({}), published: {}, peers: {} }, { cwd: dir })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('has no "next" dist-tag')
    expect(readFileSync(manifestPath, 'utf8')).toBe(before)
  }, 20_000)
})
