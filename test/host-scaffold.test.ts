/**
 * The Host-side generator bridge, exercised against the real generator this package ships.
 *
 * These cases prove the three promises the panel relies on: a valid request really
 * produces a package (with the right identity and the expected shape), and the two
 * refusals a user meets most often — a bad package name and a target directory that
 * already holds files — come back as `{ ok: false }` with a readable reason instead
 * of a rejected promise. Each case runs a real copy into a throwaway directory under
 * the OS temp dir, so nothing here is mocked.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { StarterService } from '../src/host/remote'
import { runScaffold } from '../src/host/scaffold'

const packageRoot = process.cwd()
const version = (JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')) as { version: string }).version
const bases: string[] = []

/**
 * The generator is starter-only: a generated package does not carry it, so the cases
 * that run a real copy do not apply there. The prototype case below still runs.
 */
const hasGenerator = existsSync(join(packageRoot, 'scripts', 'scaffold.mjs'))

/** A fresh temp base directory, removed after the case. */
function tempBase(): string {
  const base = mkdtempSync(join(tmpdir(), 'dsh-host-scaffold-'))
  bases.push(base)
  return base
}

/** Read and parse a generated JSON file. */
function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T
}

afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true })
})

describe.skipIf(!hasGenerator)('runScaffold', () => {
  it('generates the full plugin and reports where it went', async () => {
    const out = join(tempBase(), 'pkg')
    const result = await runScaffold(packageRoot, { name: '@acme/todo-panel', directory: out })

    expect(result.ok).toBe(true)
    expect(result.directory).toBe(out)
    // The generator talks to its caller: what it made and what to do next.
    expect(result.output).toContain('generated @acme/todo-panel')
    expect(result.output).toContain('next:')
    // The tail cap keeps the wire payload small without dropping the summary.
    expect(result.output.length).toBeLessThanOrEqual(4000)

    const manifest = readJson<{ name: string, version: string }>(join(out, 'package.json'))
    expect(manifest.name).toBe('@acme/todo-panel')
    expect(manifest.version).toBe(version)
    expect(existsSync(join(out, 'src/client/index.tsx'))).toBe(true)
  }, 20_000)

  it('expands a leading ~ to the home directory before reporting the target', async () => {
    // Rejected before spawning, so this never writes under the real home directory.
    const result = await runScaffold(packageRoot, { name: 'Not A Name', directory: '~/dsh-scaffold-probe' })
    expect(result.ok).toBe(false)
    expect(result.directory).toBe(join(homedir(), 'dsh-scaffold-probe'))
    expect(result.output).toMatch(/not a valid npm package name/iu)
  })

  it('refuses invalid package names without spawning the generator', async () => {
    for (const name of ['Not A Name', '@acme/', 'UPPER', '@acme/todo panel', '']) {
      const out = join(tempBase(), 'pkg')
      const result = await runScaffold(packageRoot, { name, directory: out })
      expect(result.ok, `name ${JSON.stringify(name)}`).toBe(false)
      expect(result.directory).toBe(out)
      expect(result.output).toMatch(/not a valid npm package name/iu)
      expect(existsSync(out), 'an invalid request must not create the target').toBe(false)
    }
  })

  it('refuses a target directory that is not empty', async () => {
    const out = join(tempBase(), 'pkg')
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, 'keep.txt'), 'already here\n')

    const result = await runScaffold(packageRoot, { name: '@acme/occupied', directory: out })

    expect(result.ok).toBe(false)
    expect(result.code).toBe('directory-not-allowed')
    expect(result.directory).toBe(out)
    // The Host refuses before spawning; the panel localizes the code.
    expect(result.output).toMatch(/empty or missing/iu)
    expect(readFileSync(join(out, 'keep.txt'), 'utf8')).toBe('already here\n')
    expect(existsSync(join(out, 'package.json'))).toBe(false)
  }, 20_000)

  it('refuses a target inside the running package', async () => {
    const out = join(packageRoot, 'scaffold-boundary-probe')
    const result = await runScaffold(packageRoot, { name: '@acme/inside', directory: out })

    expect(result.ok).toBe(false)
    expect(result.code).toBe('directory-not-allowed')
    expect(existsSync(out)).toBe(false)
  })

  it('refuses the DSH home, the default and the active profile root', async () => {
    const home = homedir()
    for (const out of [
      join(home, '.dsh', 'scaffold-boundary-probe'),
      join(home, '.dsh', 'profiles', 'web', 'scaffold-boundary-probe'),
    ]) {
      const result = await runScaffold(packageRoot, { name: '@acme/blocked', directory: out })
      expect(result.ok, out).toBe(false)
      expect(result.code, out).toBe('directory-not-allowed')
    }

    const previous = process.env.DSH_HOME
    process.env.DSH_HOME = tempBase()
    try {
      const out = join(String(process.env.DSH_HOME), 'profiles', 'web', 'scaffold-boundary-probe')
      const result = await runScaffold(packageRoot, { name: '@acme/blocked', directory: out })
      expect(result.code).toBe('directory-not-allowed')
      expect(existsSync(out)).toBe(false)
    } finally {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
  })

  it('does not let a symlink point the target into a refused root', async () => {
    const base = tempBase()
    const link = join(base, 'template-link')
    symlinkSync(packageRoot, link)
    const out = join(link, 'scaffold-boundary-probe')

    const result = await runScaffold(packageRoot, { name: '@acme/linked', directory: out })

    expect(result.ok).toBe(false)
    expect(result.code).toBe('directory-not-allowed')
    expect(existsSync(join(packageRoot, 'scaffold-boundary-probe'))).toBe(false)
  })

  it('accepts an existing empty directory', async () => {
    const out = join(tempBase(), 'empty-target')
    mkdirSync(out)
    const result = await runScaffold(packageRoot, { name: '@acme/empty-target', directory: out })

    expect(result.ok).toBe(true)
    expect(existsSync(join(out, 'package.json'))).toBe(true)
  }, 20_000)

  it('generates a host-only package with no browser half', async () => {
    const out = join(tempBase(), 'pkg')
    const result = await runScaffold(packageRoot, {
      name: '@acme/daemon',
      directory: out,
      title: 'Daemon',
      hostOnly: true,
    })

    expect(result.ok).toBe(true)
    expect(result.directory).toBe(out)
    expect(result.output).toContain('generated @acme/daemon')
    expect(result.output).toContain('host-only')

    const manifest = readJson<{ name: string, dsh: { client?: unknown } }>(join(out, 'package.json'))
    expect(manifest.name).toBe('@acme/daemon')
    expect(manifest.dsh.client).toBeUndefined()
    expect(existsSync(join(out, 'src/client'))).toBe(false)
    // The Host half and its metadata are what this shape is for.
    expect(existsSync(join(out, 'src/host/remote.ts'))).toBe(true)
    expect(existsSync(join(out, 'locale/en.json'))).toBe(true)
  }, 20_000)

  it('returns the reason instead of rejecting when the generator cannot run', async () => {
    // A package root with no generator script, and a target outside it: the child fails
    // to start, and the failure comes back as a result rather than a rejection.
    const packageRootWithoutScript = tempBase()
    const out = join(tempBase(), 'pkg')
    const result = await runScaffold(packageRootWithoutScript, { name: '@acme/missing-script', directory: out })

    expect(result.ok).toBe(false)
    expect(result.directory).toBe(out)
    expect(result.output.length).toBeGreaterThan(0)
    expect(existsSync(out)).toBe(false)
  })
})

describe('StarterService.scaffold', () => {
  it('is a Remote method whose parameters survive source-mode reflection', () => {
    // The gateway parses parameter names from the method source; destructuring or a
    // default would leave it unable to reflect `request` and `signal`.
    expect(typeof StarterService.prototype.scaffold).toBe('function')
    expect(StarterService.prototype.scaffold.toString()).toMatch(/scaffold\(request, signal\)/u)
  })
})
