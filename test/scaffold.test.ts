/**
 * The scaffold script is the repository's own promise: "copy the starter and rename
 * it in one command". These cases run it for real, in a temp directory, and assert the
 * two things that would otherwise rot silently: that no identity string survives, and
 * that the host-only shape really has no browser half.
 *
 * They stop short of `pnpm install` — that is what `--verify` is for — so the suite
 * stays fast and offline.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const root = process.cwd()
const created: string[] = []

/** Run the scaffold into a fresh temp directory and return the generated package root. */
function generate(args: readonly string[]): string {
  const base = mkdtempSync(join(tmpdir(), 'dsh-scaffold-'))
  created.push(base)
  const out = join(base, 'pkg')
  execFileSync('node', [resolve(root, 'scripts/scaffold.mjs'), out, ...args], { cwd: root, stdio: 'pipe' })
  return out
}

/** Every file under `dir`, ignoring installed dependencies. */
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === '.git') return []
    const path = join(dir, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })
}

const text = (file: string): string => readFileSync(file, 'utf8')

afterAll(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true })
})

describe('scaffold', () => {
  it('rewrites every identity string in the host + browser shape', () => {
    const out = generate(['--name', '@acme/todo-panel'])
    const manifest = JSON.parse(text(join(out, 'package.json'))) as {
      name: string
      dsh: { client?: { platform?: string } }
      files: string[]
    }

    expect(manifest.name).toBe('@acme/todo-panel')
    expect(manifest.dsh.client?.platform).toBe('web')
    expect(existsSync(join(out, 'src/client/index.tsx'))).toBe(true)
    expect(text(join(out, 'src/shared.ts'))).toContain("TAB_KIND = 'todo-panel'")
    expect(text(join(out, 'src/client/index.tsx'))).toContain("const NS = 'todo-panel'")
    expect(text(join(out, 'tsdown.config.ts'))).toContain("const ID = '@acme/todo-panel'")
    expect(text(join(out, 'cordis.patch.yml'))).toContain("name: '@acme/todo-panel'")
    expect(text(join(out, 'cordis.patch.yml'))).toContain('id: todo-panel')
    // The starter's own release history must not ship with someone else's plugin.
    expect(existsSync(join(out, 'ROADMAP.md'))).toBe(false)
    expect(manifest.files).not.toContain('ROADMAP.md')

    // The acceptance the ROADMAP promises: no trace of the source identity.
    for (const file of walk(out)) {
      if (!/\.(md|json|ts|tsx|ya?ml|mjs|css)$/u.test(file)) continue
      const body = text(file)
      expect(body, `${file} still names the starter author`).not.toMatch(/jiyr0119/iu)
      // The scaffold itself explains where a generated package came from.
      if (file.includes('/scripts/') || file.endsWith('LICENSE')) continue
      expect(body, `${file} still names the starter package`).not.toContain('dsh-plugin-starter')
    }
  })

  it('drops the browser half in the host-only shape', () => {
    const out = generate(['--name', '@acme/host-probe', '--host-only'])
    const manifest = JSON.parse(text(join(out, 'package.json'))) as {
      dsh: { client?: unknown }
      exports: Record<string, unknown>
      devDependencies: Record<string, string>
      peerDependencies?: Record<string, string>
      scripts: Record<string, string>
    }

    expect(manifest.dsh.client).toBeUndefined()
    expect(manifest.exports['./client']).toBeUndefined()
    expect(manifest.devDependencies.react).toBeUndefined()
    expect(manifest.devDependencies['lightningcss']).toBeUndefined()
    expect(manifest.peerDependencies?.react).toBeUndefined()
    expect(manifest.scripts.smoke).toBe('node scripts/smoke-host.mjs')
    expect(existsSync(join(out, 'src/client'))).toBe(false)
    expect(existsSync(join(out, 'test/dom'))).toBe(false)
    expect(existsSync(join(out, 'scripts/smoke-client.mjs'))).toBe(false)
    expect(existsSync(join(out, 'scripts/smoke-host.mjs'))).toBe(true)
    // The host half and the metadata that the Plugin Manager reads both survive.
    expect(existsSync(join(out, 'src/host/remote.ts'))).toBe(true)
    expect(existsSync(join(out, 'locale/en.json'))).toBe(true)
    expect(existsSync(join(out, 'icon.svg'))).toBe(true)
  })

  it('refuses a target directory that is not empty', () => {
    const out = generate(['--name', '@acme/occupied'])
    expect(() => execFileSync(
      'node',
      [resolve(root, 'scripts/scaffold.mjs'), out, '--name', '@acme/occupied-again'],
      { cwd: root, stdio: 'pipe' },
    )).toThrow()
  })

  it('refuses an invalid package name', () => {
    const base = mkdtempSync(join(tmpdir(), 'dsh-scaffold-'))
    created.push(base)
    expect(() => execFileSync(
      'node',
      [resolve(root, 'scripts/scaffold.mjs'), join(base, 'pkg'), '--name', 'Not A Name'],
      { cwd: root, stdio: 'pipe' },
    )).toThrow()
  })
})
