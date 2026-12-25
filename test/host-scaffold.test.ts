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
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import type { ScaffoldRequest } from '../src/shared'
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

/**
 * A fake package root whose "generator" only echoes the argv it was given. It makes the
 * Host bridge's argument plumbing observable without generating a package.
 */
function fakeGeneratorRoot(): string {
  const root = tempBase()
  mkdirSync(join(root, 'scripts'), { recursive: true })
  writeFileSync(join(root, 'scripts', 'scaffold.mjs'), 'console.log(process.argv.slice(2).join(\' \'))\n')
  return root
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

  it('refuses a display title longer than 120 characters before creating anything', async () => {
    for (const title of ['x'.repeat(121), 'x'.repeat(5000)]) {
      const out = join(tempBase(), 'pkg')
      const result = await runScaffold(packageRoot, { name: '@acme/long-title', directory: out, title })
      expect(result.ok).toBe(false)
      expect(result.code).toBe('title-invalid')
      expect(result.directory).toBe(out)
      expect(result.output).toMatch(/title is too long/u)
      expect(existsSync(out), 'a refused title must not create the target').toBe(false)
    }
  })

  it('refuses title line breaks, tabs and control characters', async () => {
    for (const title of ['Two\nLines', 'Trailing newline\n', 'Line\rReturn', 'LS\u2028here', 'Tab\there', 'Bell\u0007', 'Esc\u001b[31m']) {
      const out = join(tempBase(), 'pkg')
      const result = await runScaffold(packageRoot, { name: '@acme/control-title', directory: out, title })
      expect(result.ok, JSON.stringify(title)).toBe(false)
      expect(result.code, JSON.stringify(title)).toBe('title-invalid')
      expect(result.directory).toBe(out)
      expect(result.output, JSON.stringify(title)).toMatch(/line breaks or control characters/u)
      expect(existsSync(out), 'a refused title must not create the target').toBe(false)
    }
  })

  it('accepts the 120-character limit and trims surrounding whitespace', async () => {
    const title = 'T'.repeat(120)
    const out = join(tempBase(), 'pkg')
    const result = await runScaffold(packageRoot, { name: '@acme/limit-title', directory: out, title: ` ${title} ` })

    expect(result.ok).toBe(true)
    const meta = readJson<{ meta: { title: string } }>(join(out, 'locale', 'en.json'))
    expect(meta.meta.title).toBe(title)
  }, 20_000)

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
      join(home, '.dsh'),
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
      // The active home itself is refused even when it is an empty directory: a
      // non-empty check alone would let a generator write the whole package into it.
      const atHome = await runScaffold(packageRoot, { name: '@acme/blocked', directory: String(process.env.DSH_HOME) })
      expect(atHome.code).toBe('directory-not-allowed')
      expect(existsSync(join(String(process.env.DSH_HOME), 'package.json'))).toBe(false)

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

  it('does not let a symlink point the target into the active DSH home', async () => {
    const previous = process.env.DSH_HOME
    const dshHome = tempBase()
    mkdirSync(join(dshHome, 'profiles'), { recursive: true })
    process.env.DSH_HOME = dshHome
    try {
      const link = join(tempBase(), 'home-link')
      symlinkSync(join(dshHome, 'profiles'), link)
      const out = join(link, 'web', 'scaffold-boundary-probe')

      const result = await runScaffold(packageRoot, { name: '@acme/linked-home', directory: out })

      expect(result.ok).toBe(false)
      expect(result.code).toBe('directory-not-allowed')
      expect(existsSync(join(dshHome, 'profiles', 'web', 'scaffold-boundary-probe'))).toBe(false)
    } finally {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
  })

  it('refuses a target that is an existing regular file', async () => {
    const file = join(tempBase(), 'not-a-directory')
    writeFileSync(file, 'keep me\n')

    const result = await runScaffold(packageRoot, { name: '@acme/file-target', directory: file })

    expect(result.ok).toBe(false)
    expect(result.code).toBe('directory-not-allowed')
    expect(result.output).toMatch(/empty or missing/u)
    expect(readFileSync(file, 'utf8')).toBe('keep me\n')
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

  it('generates the clean command template through the Host bridge', async () => {
    const out = join(tempBase(), 'pkg')
    const result = await runScaffold(packageRoot, {
      name: '@acme/host-command',
      directory: out,
      title: 'Host Command',
      template: 'command',
    })

    expect(result.ok).toBe(true)
    expect(result.directory).toBe(out)
    expect(result.output).toContain('generated @acme/host-command')
    expect(result.output).toContain('template: command')
    expect(result.output).toContain('derived command name: acme-host-command')
    expect(result.output).toContain('next:')
    expect(readFileSync(join(out, 'src/index.ts'), 'utf8')).toContain("export const COMMAND_NAME = 'acme-host-command'")
    expect(readFileSync(join(out, 'cordis.patch.yml'), 'utf8')).toContain("name: '@acme/host-command'")
    expect(readFileSync(join(out, 'locale/en.json'), 'utf8')).toContain('"title": "Host Command"')
    expect(existsSync(join(out, 'src/host/remote.ts'))).toBe(false)
    expect(existsSync(join(out, 'src/client'))).toBe(false)
    expect(existsSync(join(out, 'scripts', 'scaffold.mjs'))).toBe(false)
  }, 20_000)

  it('generates the clean panel template through the Host bridge', async () => {
    const out = join(tempBase(), 'pkg')
    const result = await runScaffold(packageRoot, {
      name: '@acme/host-panel',
      directory: out,
      title: 'Host Panel',
      template: 'panel',
    })

    expect(result.ok).toBe(true)
    expect(result.directory).toBe(out)
    expect(result.output).toContain('generated @acme/host-panel')
    expect(result.output).toContain('template: panel (clean Host + browser plugin)')
    expect(result.output).toContain('derived slug: plugin-acme-host-panel / namespace: acmeHostPanel')
    expect(result.output).toContain('next:')
    // Both halves are the clean ones: a Host service plus the sidebar client, neither
    // the starter's demo Remote surface nor its install pipeline.
    expect(readFileSync(join(out, 'src/index.ts'), 'utf8')).toContain('export const Config = z.object')
    expect(readFileSync(join(out, 'src/host/remote.ts'), 'utf8')).toContain('export class GreetingService')
    expect(readFileSync(join(out, 'src/client/index.tsx'), 'utf8')).toContain("export const inject = ['slots', 'locale']")
    // The panel's tab kind / row id / exported name carry the `plugin-` prefix; the
    // namespace stays the camelCase identifier.
    expect(readFileSync(join(out, 'src/shared.ts'), 'utf8')).toContain("TAB_KIND = 'plugin-acme-host-panel'")
    expect(readFileSync(join(out, 'src/shared.ts'), 'utf8')).toContain("REMOTE_NAMESPACE = 'acmeHostPanel'")
    expect(readFileSync(join(out, 'cordis.patch.yml'), 'utf8')).toContain("id: 'plugin-acme-host-panel'")
    expect(readFileSync(join(out, 'cordis.patch.yml'), 'utf8')).toContain("name: '@acme/host-panel'")
    expect(readFileSync(join(out, 'locale/en.json'), 'utf8')).toContain('"title": "Host Panel"')
    expect(existsSync(join(out, 'src/host/install.ts'))).toBe(false)
    expect(existsSync(join(out, 'src/host/scaffold.ts'))).toBe(false)
    expect(existsSync(join(out, 'scripts', 'scaffold.mjs'))).toBe(false)
  }, 20_000)

  it('prefixes the panel tab kind for a shipped-kind name through the Host bridge', async () => {
    const out = join(tempBase(), 'pkg')
    const result = await runScaffold(packageRoot, {
      name: 'guide',
      directory: out,
      template: 'panel',
    })

    expect(result.ok).toBe(true)
    expect(result.output).toContain('derived slug: plugin-guide / namespace: guide')
    const shared = readFileSync(join(out, 'src/shared.ts'), 'utf8')
    expect(shared).toContain("TAB_KIND = 'plugin-guide'")
    expect(shared).toContain("REMOTE_NAMESPACE = 'guide'")
    expect(readFileSync(join(out, 'cordis.patch.yml'), 'utf8')).toContain("id: 'plugin-guide'")
    expect(readFileSync(join(out, 'cordis.patch.yml'), 'utf8')).toContain("name: 'guide'")
  }, 20_000)
})

describe('runScaffold template selection', () => {
  it('passes the resolved template to the generator and keeps hostOnly as the legacy alias', async () => {
    const fakeRoot = fakeGeneratorRoot()
    const cases: { label: string, request: Partial<ScaffoldRequest>, template: string }[] = [
      { label: 'default', request: {}, template: 'full' },
      { label: 'legacy hostOnly', request: { hostOnly: true }, template: 'host-only' },
      { label: 'explicit host-only', request: { template: 'host-only' }, template: 'host-only' },
      { label: 'command', request: { template: 'command' }, template: 'command' },
      { label: 'tool', request: { template: 'tool' }, template: 'tool' },
      { label: 'panel', request: { template: 'panel' }, template: 'panel' },
      { label: 'template wins over hostOnly', request: { hostOnly: true, template: 'tool' }, template: 'tool' },
    ]
    for (const { label, request, template } of cases) {
      const out = join(tempBase(), 'pkg')
      const result = await runScaffold(fakeRoot, { name: '@acme/template-probe', directory: out, ...request })

      expect(result.ok, label).toBe(true)
      const argv = result.output.split(' ')
      expect(argv, label).toContain('@acme/template-probe')
      // The bridge resolves the template on its side and always passes `--template <id>`;
      // the legacy flag is never forwarded.
      const index = argv.indexOf('--template')
      expect(argv.slice(index, index + 2), label).toEqual(['--template', template])
      expect(argv, label).not.toContain('--host-only')
    }
  })

  it('refuses an unknown template with template-invalid before spawning the generator', async () => {
    const fakeRoot = fakeGeneratorRoot()
    for (const template of ['bogus', 'FULL', '', 42, null] as unknown[]) {
      const out = join(tempBase(), 'pkg')
      const result = await runScaffold(fakeRoot, {
        name: '@acme/bad-template',
        directory: out,
        template: template as never,
      })

      expect(result.ok, JSON.stringify(template)).toBe(false)
      expect(result.code, JSON.stringify(template)).toBe('template-invalid')
      expect(result.directory, JSON.stringify(template)).toBe(out)
      expect(result.output, JSON.stringify(template)).toMatch(/not a valid template/u)
      expect(result.output, JSON.stringify(template)).not.toContain('--template')
      expect(existsSync(out), 'a refused template must not create the target').toBe(false)
    }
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

describe.skipIf(!hasGenerator)('StarterService.scaffold with the generator', () => {
  it('runs the requested clean template through the Host service', async () => {
    const out = join(tempBase(), 'pkg')
    const service = new StarterService(new Context())
    const result = await service.scaffold(
      { name: '@acme/host-tool', directory: out, title: 'Host Tool', template: 'tool' },
      new AbortController().signal,
    )

    expect(result.ok).toBe(true)
    expect(readFileSync(join(out, 'src/index.ts'), 'utf8')).toContain("export const TOOL_NAME = 'acme_host_tool'")
    expect(readFileSync(join(out, 'cordis.patch.yml'), 'utf8')).toContain("id: 'acme_host_tool'")
    expect(existsSync(join(out, 'src/host/remote.ts'))).toBe(false)
    expect(existsSync(join(out, 'src/client'))).toBe(false)
  }, 20_000)

  it('runs the panel template through the Host service', async () => {
    const out = join(tempBase(), 'pkg')
    const service = new StarterService(new Context())
    const result = await service.scaffold(
      { name: '@acme/panel-notes', directory: out, title: 'Panel Notes', template: 'panel' },
      new AbortController().signal,
    )

    expect(result.ok).toBe(true)
    expect(readFileSync(join(out, 'src/shared.ts'), 'utf8')).toContain("REMOTE_NAMESPACE = 'acmePanelNotes'")
    expect(readFileSync(join(out, 'src/client/index.tsx'), 'utf8')).toContain("ctx.inject(['remote', 'remote.acmePanelNotes']")
    expect(readFileSync(join(out, 'cordis.patch.yml'), 'utf8')).toContain("id: 'plugin-acme-panel-notes'")
    expect(readFileSync(join(out, 'src/shared.ts'), 'utf8')).toContain("TAB_KIND = 'plugin-acme-panel-notes'")
    expect(existsSync(join(out, 'src/host/scaffold.ts'))).toBe(false)
  }, 20_000)
})
