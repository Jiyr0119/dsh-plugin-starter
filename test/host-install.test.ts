/**
 * The Host-side install pipeline, exercised against real temp directories with injected
 * fakes for the two things tests must never do: run `pnpm` or touch the real Plugin
 * Manager.
 *
 * What these cases pin down is the wire contract the panel renders: the four ordered
 * stages, the exact event order for a success, one `done` event for every refusal and
 * failure (the stream never rejects), the stable `code` each outcome carries, and the
 * manager call shape — an absolute directory spec, `{ enabled: true }`, and a
 * `listBundles({ names })` check before claiming the plugin is observable. Cancellation
 * is checked before the first command, between stages (including on the register row,
 * before the manager is called) and while a command is in flight; a cancel that lands
 * after `installBundle` starts is awaited to the manager's real outcome instead of
 * being reported as a cancellation.
 */
import { Context } from '@deepseek-ai/cordis'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InstallDoneEvent, InstallEvent, InstallRequest, InstallStage, InstallStageEvent } from '../src/shared'
import { BUILD_TIMEOUT_MS, DEPS_TIMEOUT_MS, runInstall, runPnpmCommand } from '../src/host/install'
import type { InstallChangeResult, InstallCommandRequest, InstallCommandResult, InstallCommandRunner, InstallManager, InstallManagerError } from '../src/host/install'
import { StarterService } from '../src/host/remote'
import { canonicalPath } from '../src/host/scaffold'

const packageRoot = process.cwd()
const bases: string[] = []

/** A fresh canonical temp base directory, removed after the case. */
function tempBase(): string {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-host-install-')))
  bases.push(base)
  return base
}

/** The manifest a generated plugin ships: a valid name and a bundle patch declaration. */
const GENERATED_MANIFEST = {
  name: '@acme/todo-panel',
  version: '1.0.0',
  dsh: { bundle: { patch: './cordis.patch.yml' } },
}

/** Write only a package.json into `dir` (created when missing); no bundle patch is created. */
function manifestDir(dir: string, manifest: Record<string, unknown>): string {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  return dir
}

/** Write a generated-plugin-shaped directory: manifest plus the patch file it declares. */
function pluginDir(dir: string, manifest: Record<string, unknown> = GENERATED_MANIFEST): string {
  manifestDir(dir, manifest)
  writeFileSync(join(dir, 'cordis.patch.yml'), '- id: starter\n')
  return dir
}

/** A live signal, as the gateway supplies one. */
function live(): AbortSignal {
  return new AbortController().signal
}

/** Run `body` with temporary environment overrides, restoring the previous values. */
async function withEnv(overrides: Readonly<Record<string, string>>, body: () => Promise<void>): Promise<void> {
  const previous: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(overrides)) {
    previous[key] = process.env[key]
    process.env[key] = value
  }
  try {
    await body()
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

/** Write an executable POSIX shell script into `dir` and return its absolute path. */
function fakeExecutable(dir: string, name: string, body: string): string {
  const file = join(dir, name)
  writeFileSync(file, `#!/bin/sh\n${body}\n`)
  chmodSync(file, 0o755)
  return file
}

/** Drain a stream into an array. */
async function collect(source: AsyncIterable<InstallEvent>): Promise<InstallEvent[]> {
  const events: InstallEvent[] = []
  for await (const event of source) events.push(event)
  return events
}

/** Compact `stage:status` / `done:ok` labels, for order assertions. */
function labels(events: readonly InstallEvent[]): string[] {
  return events.map((event) => event.kind === 'done' ? `done:${String(event.ok)}` : `${event.stage}:${event.status}`)
}

/** The final `done` event, asserting the stream ended with one. */
function doneOf(events: readonly InstallEvent[]): InstallDoneEvent {
  const last = events.at(-1)
  expect(last?.kind, 'the stream must end with a done event').toBe('done')
  return last as InstallDoneEvent
}

/** The `stage` event matching a stage name and status. */
function stage(events: readonly InstallEvent[], name: InstallStage, status: 'start' | 'ok' | 'failed'): InstallStageEvent {
  const found = events.find((event): event is InstallStageEvent => event.kind === 'stage' && event.stage === name && event.status === status)
  expect(found, `missing ${name}:${status} event`).toBeDefined()
  return found as InstallStageEvent
}

/** A scripted command runner: records each request and answers through `behaviour`. */
function fakeRunner(
  behaviour: (request: InstallCommandRequest) => InstallCommandResult | Promise<InstallCommandResult> = () => ({ ok: true, output: '' }),
): { run: InstallCommandRunner, calls: InstallCommandRequest[] } {
  const calls: InstallCommandRequest[] = []
  const run: InstallCommandRunner = async (request) => {
    calls.push(request)
    return behaviour(request)
  }
  return { run, calls }
}

/** The change result the fake manager resolves with by default: live and applied. */
function applied(overrides: Partial<InstallChangeResult> = {}): InstallChangeResult {
  return {
    changed: true,
    application: 'applied',
    stage: 'enable',
    target: '@acme/todo-panel',
    enabled: true,
    bundle: '@acme/todo-panel',
    version: '1.0.0',
    ...overrides,
  }
}

/** A fake manager whose two methods are spies; defaults: applied install, listed + enabled bundle. */
function makeManager(options: {
  install?: InstallManager['installBundle']
  list?: InstallManager['listBundles']
} = {}) {
  const installBundle = vi.fn<InstallManager['installBundle']>(options.install ?? (async () => applied()))
  const listBundles = vi.fn<InstallManager['listBundles']>(options.list ?? (async () => [{ name: '@acme/todo-panel', enabled: true }]))
  const manager: InstallManager = { installBundle, listBundles }
  return { manager, installBundle, listBundles }
}

/** Run the real pipeline against the real package root and collect its events. */
function install(
  dir: string,
  manager: InstallManager | null | undefined,
  runner: InstallCommandRunner,
  signal: AbortSignal = live(),
): Promise<InstallEvent[]> {
  return collect(runInstall({ directory: dir }, packageRoot, manager, signal, { runCommand: runner }))
}

afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true })
})

describe('runInstall', () => {
  it('installs a generated plugin through deps, build, register and verify', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const runner = fakeRunner((request) => ({
      ok: true,
      output: request.args[0] === 'install' ? 'dependencies: installed' : 'built in 2s',
    }))
    const { manager, installBundle, listBundles } = makeManager()
    const signal = live()

    const events = await collect(runInstall({ directory: dir }, packageRoot, manager, signal, { runCommand: runner.run }))

    // The exact wire sequence the panel renders for a successful install.
    expect(events).toEqual([
      { kind: 'stage', stage: 'deps', status: 'start', detail: 'Installing dependencies with pnpm install' },
      { kind: 'stage', stage: 'deps', status: 'ok', detail: 'Dependencies installed' },
      { kind: 'stage', stage: 'build', status: 'start', detail: 'Building the plugin with pnpm build' },
      { kind: 'stage', stage: 'build', status: 'ok', detail: 'Plugin built' },
      { kind: 'stage', stage: 'register', status: 'start', detail: 'Registering the plugin in the running DSH profile' },
      { kind: 'stage', stage: 'register', status: 'ok', detail: 'Plugin installed and applied' },
      { kind: 'stage', stage: 'verify', status: 'start', detail: 'Verifying the bundle is installed and enabled' },
      { kind: 'stage', stage: 'verify', status: 'ok', detail: 'Bundle is installed and enabled' },
      { kind: 'done', ok: true, name: '@acme/todo-panel', directory: dir, message: 'Plugin @acme/todo-panel installed and enabled' },
    ])
    // The done event carries no failure code and no restart flag on a live install.
    expect(doneOf(events)).not.toHaveProperty('code')
    expect(doneOf(events)).not.toHaveProperty('restartRequired')

    // Two pnpm runs, no shell, in the canonical generated directory, under the documented
    // timeouts, both wired to the caller's signal. Deps runs `--ignore-workspace` so a
    // plugin generated inside a parent pnpm workspace still installs standalone.
    expect(runner.calls.map((call) => call.args)).toEqual([['install', '--ignore-workspace'], ['build']])
    for (const call of runner.calls) {
      expect(call.command).toBe('pnpm')
      expect(call.cwd).toBe(dir)
      expect(call.signal).toBe(signal)
    }
    expect(DEPS_TIMEOUT_MS).toBe(240_000)
    expect(BUILD_TIMEOUT_MS).toBe(180_000)
    expect(runner.calls[0]?.timeoutMs).toBe(DEPS_TIMEOUT_MS)
    expect(runner.calls[1]?.timeoutMs).toBe(BUILD_TIMEOUT_MS)

    // The manager installs the absolute local directory with activation requested…
    expect(installBundle).toHaveBeenCalledTimes(1)
    expect(installBundle).toHaveBeenCalledWith(dir, { enabled: true })
    // …and only after the applied change does verification list exactly that bundle.
    expect(listBundles).toHaveBeenCalledTimes(1)
    expect(listBundles).toHaveBeenCalledWith({ names: ['@acme/todo-panel'] })
  })

  it('runs pnpm through the launcher invocation when the profile supplies one', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const runner = fakeRunner()
    const { manager, installBundle } = makeManager()
    // The packaged Desktop app bundles its pnpm runtime and passes it as
    // `profileContext.packageManager`; the pipeline must use it verbatim, with the
    // pnpm command appended after the launcher's own arguments.
    const packageManager = {
      command: '/runtime/electron',
      args: ['--expose-internals', '/runtime/pnpm.mjs'],
      env: { ELECTRON_RUN_AS_NODE: '1', PATH: '/runtime/bin:/usr/bin' },
    }

    const events = await collect(runInstall({ directory: dir }, packageRoot, manager, live(), {
      runCommand: runner.run,
      packageManager,
    }))

    expect(labels(events)).toEqual([
      'deps:start', 'deps:ok', 'build:start', 'build:ok',
      'register:start', 'register:ok', 'verify:start', 'verify:ok', 'done:true',
    ])
    expect(runner.calls).toHaveLength(2)
    expect(runner.calls[0]).toMatchObject({
      command: '/runtime/electron',
      args: ['--expose-internals', '/runtime/pnpm.mjs', 'install', '--ignore-workspace'],
      cwd: dir,
      timeoutMs: DEPS_TIMEOUT_MS,
      env: packageManager.env,
    })
    expect(runner.calls[1]).toMatchObject({
      command: '/runtime/electron',
      args: ['--expose-internals', '/runtime/pnpm.mjs', 'build'],
      cwd: dir,
      timeoutMs: BUILD_TIMEOUT_MS,
      env: packageManager.env,
    })
    expect(installBundle).toHaveBeenCalledWith(dir, { enabled: true })
  })

  it('expands ~ to the home directory and installs the plugin from there', async () => {
    // A private HOME so the tilde target stays under the temp directory, never the real home.
    const home = tempBase()
    const dir = pluginDir(join(home, 'my-plugin'))
    const runner = fakeRunner()
    const { manager, installBundle, listBundles } = makeManager()

    await withEnv({ HOME: home }, async () => {
      const events = await collect(runInstall({ directory: '~/my-plugin' }, packageRoot, manager, live(), { runCommand: runner.run }))

      expect(labels(events)).toEqual([
        'deps:start', 'deps:ok', 'build:start', 'build:ok',
        'register:start', 'register:ok', 'verify:start', 'verify:ok', 'done:true',
      ])
      // Everything downstream of validation sees the expanded, canonical absolute path.
      expect(runner.calls.map((call) => call.cwd)).toEqual([dir, dir])
      expect(installBundle).toHaveBeenCalledWith(dir, { enabled: true })
      expect(listBundles).toHaveBeenCalledWith({ names: ['@acme/todo-panel'] })
      expect(doneOf(events)).toEqual({
        kind: 'done',
        ok: true,
        name: '@acme/todo-panel',
        directory: dir,
        message: 'Plugin @acme/todo-panel installed and enabled',
      })
    })
  })

  it('expands a leading ~ to the canonical home directory', async () => {
    const events = await install('~/dsh-install-probe-missing', makeManager().manager, fakeRunner().run)

    expect(labels(events)).toEqual(['done:false'])
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'not-generated',
      name: '',
      directory: canonicalPath(join(homedir(), 'dsh-install-probe-missing')),
    })
  })

  it('does not spawn pnpm when the directory is missing, not a plugin, or has no usable bundle patch', async () => {
    const base = tempBase()
    const missing = join(base, 'does-not-exist')
    const empty = join(base, 'empty')
    mkdirSync(empty)
    const invalidJson = join(base, 'invalid-json')
    mkdirSync(invalidJson)
    writeFileSync(join(invalidJson, 'package.json'), '{ not json')
    const file = join(base, 'not-a-directory.txt')
    writeFileSync(file, 'keep me\n')
    const outsidePatch = join(base, 'outside.patch.yml')
    writeFileSync(outsidePatch, '- id: outside\n')

    // A valid name is not enough: a generated plugin also declares `dsh.bundle.patch`
    // and ships that file inside its own directory. Checking it before deps/build turns
    // a wrong directory or an escaping patch into an immediate not-generated refusal.
    const noBundle = manifestDir(join(base, 'no-bundle'), { name: '@acme/no-bundle', version: '1.0.0' })
    const missingPatch = manifestDir(join(base, 'missing-patch'), {
      name: '@acme/missing-patch', version: '1.0.0', dsh: { bundle: { patch: './cordis.patch.yml' } },
    })
    const escapingPatch = manifestDir(join(base, 'escaping-patch'), {
      name: '@acme/escaping-patch', version: '1.0.0', dsh: { bundle: { patch: '../outside.patch.yml' } },
    })
    const absolutePatch = manifestDir(join(base, 'absolute-patch'), {
      name: '@acme/absolute-patch', version: '1.0.0', dsh: { bundle: { patch: outsidePatch } },
    })
    const directoryPatch = manifestDir(join(base, 'directory-patch'), {
      name: '@acme/directory-patch', version: '1.0.0', dsh: { bundle: { patch: './not-a-file' } },
    })
    mkdirSync(join(directoryPatch, 'not-a-file'))
    const linkedPatch = manifestDir(join(base, 'linked-patch'), {
      name: '@acme/linked-patch', version: '1.0.0', dsh: { bundle: { patch: './cordis.patch.yml' } },
    })
    symlinkSync(outsidePatch, join(linkedPatch, 'cordis.patch.yml'))

    const cases: { label: string, dir: string, name: string, message: RegExp }[] = [
      { label: 'missing directory', dir: missing, name: '', message: /No generated plugin was found/u },
      { label: 'empty directory', dir: empty, name: '', message: /No package\.json was found/u },
      { label: 'invalid manifest JSON', dir: invalidJson, name: '', message: /not valid JSON/u },
      { label: 'regular file', dir: file, name: '', message: /not a directory/u },
      { label: 'no dsh.bundle.patch', dir: noBundle, name: '@acme/no-bundle', message: /does not declare dsh\.bundle\.patch/u },
      { label: 'missing patch file', dir: missingPatch, name: '@acme/missing-patch', message: /dsh\.bundle\.patch file is missing/u },
      { label: 'relative patch escaping', dir: escapingPatch, name: '@acme/escaping-patch', message: /points outside the plugin directory/u },
      { label: 'absolute patch outside', dir: absolutePatch, name: '@acme/absolute-patch', message: /points outside the plugin directory/u },
      { label: 'patch is a directory', dir: directoryPatch, name: '@acme/directory-patch', message: /dsh\.bundle\.patch path is not a file/u },
      { label: 'symlinked patch escaping', dir: linkedPatch, name: '@acme/linked-patch', message: /points outside the plugin directory/u },
    ]

    for (const { label, dir, name, message } of cases) {
      const runner = fakeRunner()
      const { manager, installBundle, listBundles } = makeManager()
      const events = await install(dir, manager, runner.run)

      expect(labels(events), label).toEqual(['done:false'])
      const done = doneOf(events)
      expect(done, label).toMatchObject({ ok: false, code: 'not-generated', name, directory: canonicalPath(dir) })
      expect(done.message, label).toMatch(message)
      expect(done, label).not.toHaveProperty('restartRequired')
      expect(runner.calls, label).toHaveLength(0)
      expect(installBundle, label).not.toHaveBeenCalled()
      expect(listBundles, label).not.toHaveBeenCalled()
    }
    // Refusals read but never write: the regular file, the outside patch and the
    // escaping-patch directory are all exactly as this test left them.
    expect(readFileSync(file, 'utf8')).toBe('keep me\n')
    expect(readFileSync(outsidePatch, 'utf8')).toBe('- id: outside\n')
    expect(existsSync(join(escapingPatch, 'cordis.patch.yml'))).toBe(false)
    expect(existsSync(join(absolutePatch, 'cordis.patch.yml'))).toBe(false)
  })

  it('refuses an empty or malformed request directory as not-generated', async () => {
    const { manager, installBundle } = makeManager()
    const runner = fakeRunner()
    for (const request of [{ directory: '' }, { directory: '   ' }, {}] as InstallRequest[]) {
      const events = await collect(runInstall(request, packageRoot, manager, live(), { runCommand: runner.run }))
      expect(labels(events), JSON.stringify(request)).toEqual(['done:false'])
      expect(doneOf(events), JSON.stringify(request)).toMatchObject({ ok: false, code: 'not-generated', name: '', directory: '' })
    }
    expect(runner.calls).toHaveLength(0)
    expect(installBundle).not.toHaveBeenCalled()
  })

  it('refuses a manifest whose name is not a valid npm package name', async () => {
    const base = tempBase()
    const cases: { dir: string, manifest: Record<string, unknown>, name: string }[] = [
      { dir: 'spaces', manifest: { name: 'Not A Name', version: '1.0.0' }, name: 'Not A Name' },
      { dir: 'empty-scope', manifest: { name: '@acme/', version: '1.0.0' }, name: '@acme/' },
      { dir: 'uppercase', manifest: { name: 'UPPER', version: '1.0.0' }, name: 'UPPER' },
      { dir: 'no-name', manifest: { version: '1.0.0' }, name: '' },
    ]
    for (const { dir: label, manifest, name } of cases) {
      const dir = pluginDir(join(base, label), manifest)
      const runner = fakeRunner()
      const { manager, installBundle } = makeManager()
      const events = await install(dir, manager, runner.run)

      expect(labels(events), label).toEqual(['done:false'])
      const done = doneOf(events)
      expect(done, label).toMatchObject({ ok: false, code: 'name-invalid', name, directory: dir })
      expect(done.message, label).toMatch(/not a valid npm package name/u)
      expect(runner.calls, label).toHaveLength(0)
      expect(installBundle, label).not.toHaveBeenCalled()
      // The generated directory is left as it was.
      expect(existsSync(join(dir, 'package.json')), label).toBe(true)
    }
  })

  it('refuses a directory inside the template package, directly or through a symlink', async () => {
    const probe = join(packageRoot, 'install-boundary-probe')
    const link = join(tempBase(), 'template-link')
    symlinkSync(packageRoot, link)

    for (const dir of [probe, join(link, 'install-boundary-probe')]) {
      const runner = fakeRunner()
      const { manager, installBundle } = makeManager()
      const events = await install(dir, manager, runner.run)

      expect(labels(events), dir).toEqual(['done:false'])
      // Boundary first: a missing path under the package is still refused as forbidden,
      // never as "not generated", and its name is not read from the package manifest.
      expect(doneOf(events), dir).toMatchObject({
        ok: false,
        code: 'directory-not-allowed',
        name: '',
        directory: canonicalPath(probe),
      })
      expect(runner.calls, dir).toHaveLength(0)
      expect(installBundle, dir).not.toHaveBeenCalled()
    }
    expect(existsSync(probe)).toBe(false)
  })

  it('refuses targets inside ~/.dsh, the active DSH home and the active profile directory', async () => {
    // `~/.dsh` is refused even when the path does not exist yet.
    const defaultProbe = join(homedir(), '.dsh', 'install-boundary-probe')
    const defaultEvents = await install(defaultProbe, makeManager().manager, fakeRunner().run)
    expect(labels(defaultEvents)).toEqual(['done:false'])
    expect(doneOf(defaultEvents)).toMatchObject({
      ok: false,
      code: 'directory-not-allowed',
      name: '',
      directory: canonicalPath(defaultProbe),
    })

    // A tilde form of the same forbidden root is resolved before the check.
    const tildeEvents = await install('~/.dsh/install-boundary-probe', makeManager().manager, fakeRunner().run)
    expect(labels(tildeEvents)).toEqual(['done:false'])
    expect(doneOf(tildeEvents)).toMatchObject({
      ok: false,
      code: 'directory-not-allowed',
      name: '',
      directory: canonicalPath(defaultProbe),
    })

    // An existing, otherwise valid generated plugin under a custom DSH_HOME.
    const dshHome = join(tempBase(), 'dsh-home')
    const dshPlugin = pluginDir(join(dshHome, 'profiles', 'web', 'my-plugin'))
    await withEnv({ DSH_HOME: dshHome }, async () => {
      const manager = makeManager()
      const runner = fakeRunner()
      for (const dir of [dshHome, join(dshHome, 'profiles'), dshPlugin]) {
        const events = await install(dir, manager.manager, runner.run)
        expect(labels(events), dir).toEqual(['done:false'])
        expect(doneOf(events), dir).toMatchObject({ ok: false, code: 'directory-not-allowed', name: '', directory: dir })
      }
      // A symlink pointing into the active home cannot smuggle the target past the check.
      const link = join(tempBase(), 'home-link')
      symlinkSync(dshHome, link)
      const linked = await install(join(link, 'profiles', 'web', 'my-plugin'), manager.manager, runner.run)
      expect(labels(linked)).toEqual(['done:false'])
      expect(doneOf(linked)).toMatchObject({ ok: false, code: 'directory-not-allowed', name: '' })
      expect(runner.calls).toHaveLength(0)
      expect(manager.installBundle).not.toHaveBeenCalled()
      // Nothing inside the forbidden root was touched.
      expect(existsSync(join(dshPlugin, 'node_modules'))).toBe(false)
      expect(readFileSync(join(dshPlugin, 'package.json'), 'utf8')).toContain('@acme/todo-panel')
    })

    // An existing generated plugin inside a custom profile directory outside ~/.dsh.
    const profileDir = join(tempBase(), 'profile')
    const profilePlugin = pluginDir(join(profileDir, 'my-plugin'))
    await withEnv({ DSH_PROFILE_DIR: profileDir }, async () => {
      const manager = makeManager()
      const runner = fakeRunner()
      for (const dir of [profileDir, profilePlugin]) {
        const events = await install(dir, manager.manager, runner.run)
        expect(labels(events), dir).toEqual(['done:false'])
        expect(doneOf(events), dir).toMatchObject({ ok: false, code: 'directory-not-allowed', name: '', directory: dir })
      }
      expect(runner.calls).toHaveLength(0)
      expect(manager.installBundle).not.toHaveBeenCalled()
      expect(readFileSync(join(profilePlugin, 'package.json'), 'utf8')).toContain('@acme/todo-panel')
    })
  })

  it('refuses before running any command when the plugin manager is unavailable', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const runner = fakeRunner()
    const managers: (InstallManager | null | undefined)[] = [
      undefined,
      null,
      {} as InstallManager,
      { installBundle: 'not a function' } as unknown as InstallManager,
    ]
    for (const manager of managers) {
      const events = await install(dir, manager, runner.run)
      expect(labels(events)).toEqual(['done:false'])
      expect(doneOf(events)).toMatchObject({
        ok: false,
        code: 'plugin-manager-unavailable',
        name: '@acme/todo-panel',
        directory: dir,
      })
    }
    // The refusal comes before deps/build: no point installing dependencies for a
    // profile that cannot register the result.
    expect(runner.calls).toHaveLength(0)
  })

  it('stops at deps when pnpm install fails and clamps the output tail', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const long = `${'x'.repeat(5000)}END-OF-PNPM-LOG`
    const runner = fakeRunner(() => ({ ok: false, output: long }))
    const { manager, installBundle, listBundles } = makeManager()

    const events = await install(dir, manager, runner.run)

    expect(labels(events)).toEqual(['deps:start', 'deps:failed', 'done:false'])
    const failed = stage(events, 'deps', 'failed')
    expect(failed.detail).toMatch(/pnpm install failed/u)
    expect(failed.output).toHaveLength(4000)
    expect(failed.output?.endsWith('END-OF-PNPM-LOG')).toBe(true)
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'deps-failed',
      name: '@acme/todo-panel',
      directory: dir,
      message: 'Dependency installation failed',
    })
    expect(runner.calls.map((call) => call.args)).toEqual([['install', '--ignore-workspace']])
    expect(installBundle).not.toHaveBeenCalled()
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('stops at build when pnpm build fails without registering anything', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const runner = fakeRunner((request) => request.args[0] === 'install'
      ? { ok: true, output: 'installed' }
      : { ok: false, output: 'error TS2304: Cannot find name \'foo\'' })
    const { manager, installBundle, listBundles } = makeManager()

    const events = await install(dir, manager, runner.run)

    expect(labels(events)).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:failed', 'done:false'])
    const failed = stage(events, 'build', 'failed')
    expect(failed.detail).toMatch(/pnpm build failed/u)
    expect(failed.output).toContain('error TS2304')
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'build-failed',
      name: '@acme/todo-panel',
      directory: dir,
      message: 'Plugin build failed',
    })
    expect(runner.calls.map((call) => call.args)).toEqual([['install', '--ignore-workspace'], ['build']])
    expect(installBundle).not.toHaveBeenCalled()
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('treats a runner that throws as a failed stage rather than a rejected stream', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const runner: InstallCommandRunner = () => {
      throw new Error('pnpm could not be spawned')
    }
    const { manager, installBundle } = makeManager()

    const events = await install(dir, manager, runner)

    expect(labels(events)).toEqual(['deps:start', 'deps:failed', 'done:false'])
    expect(stage(events, 'deps', 'failed').output).toBe('pnpm could not be spawned')
    expect(doneOf(events)).toMatchObject({ ok: false, code: 'deps-failed' })
    expect(installBundle).not.toHaveBeenCalled()
  })

  it('maps a resolved already-installed change result to already-installed', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const runner = fakeRunner()
    const { manager, installBundle, listBundles } = makeManager({
      install: async () => ({
        changed: false,
        application: 'failed',
        stage: 'install',
        target: dir,
        enabled: true,
        error: { code: 'already-installed' },
      }),
    })

    const events = await install(dir, manager, runner.run)

    expect(labels(events)).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', 'register:failed', 'done:false'])
    const failed = stage(events, 'register', 'failed')
    expect(failed.detail).toBe('The plugin is already installed in this profile')
    expect(failed).not.toHaveProperty('output')
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'already-installed',
      name: '@acme/todo-panel',
      directory: dir,
      message: 'The plugin is already installed in this profile',
    })
    expect(installBundle).toHaveBeenCalledWith(dir, { enabled: true })
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('maps a rejected already-installed error to the same code', async () => {
    const errors: unknown[] = [
      Object.assign(new Error('plugin-manager: already-installed'), { code: 'already-installed' }),
      new Error('the plugin is already installed in this profile'),
    ]
    for (const error of errors) {
      const dir = pluginDir(join(tempBase(), 'pkg'))
      const { manager, listBundles } = makeManager({
        install: () => {
          throw error
        },
      })
      const events = await install(dir, manager, fakeRunner().run)

      expect(labels(events)).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', 'register:failed', 'done:false'])
      expect(doneOf(events)).toMatchObject({ ok: false, code: 'already-installed', name: '@acme/todo-panel', directory: dir })
      expect(listBundles).not.toHaveBeenCalled()
    }
  })

  it('reports a failed registration with the diagnostic tail and pending build approvals', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const diagnostic = `${'pnpm: note '.repeat(900)}ERR_PNPM_UNSUPPORTED_ENGINE: wanted node >=22\n`
    const { manager, installBundle, listBundles } = makeManager({
      install: async () => ({
        changed: false,
        application: 'failed',
        stage: 'install',
        target: dir,
        enabled: true,
        error: { code: 'operation-error', diagnostic },
        pendingBuilds: ['esbuild', 'sharp'],
      }),
    })

    const events = await install(dir, manager, fakeRunner().run)

    expect(labels(events)).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', 'register:failed', 'done:false'])
    const failed = stage(events, 'register', 'failed')
    expect(failed.detail).toBe('Plugin registration failed')
    expect(failed.output).toHaveLength(4000)
    expect(failed.output).toContain('ERR_PNPM_UNSUPPORTED_ENGINE')
    // The code is appended after the diagnostic so the tail clamp cannot drop it.
    expect(failed.output).toContain('operation-error')
    const done = doneOf(events)
    expect(done.ok).toBe(false)
    expect(done.code).toBe('register-failed')
    // The done message keeps a one-line excerpt from the informative end of the output,
    // prefixed with the manager's error code…
    expect(done.message).toContain('Plugin registration failed:')
    expect(done.message).toContain('operation-error')
    expect(done.message).toContain('ERR_PNPM_UNSUPPORTED_ENGINE')
    expect(done.message.length).toBeLessThan(1000)
    // …and names the scripts the manager cannot install without explicit approval.
    expect(done.message).toContain('esbuild')
    expect(done.message).toContain('sharp')
    expect(installBundle).toHaveBeenCalledWith(dir, { enabled: true })
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('surfaces management codes without a diagnostic, including incompatible and platform details', async () => {
    // A code-only refusal used to leave the failed register row with no output and the
    // panel with only the generic code; the code, the incompatible packages and the
    // supported platforms must all reach the stage output and the done message.
    const cases: { label: string, error: InstallManagerError, output: RegExp, message: RegExp }[] = [
      { label: 'not-bundle', error: { code: 'not-bundle' }, output: /^not-bundle$/u, message: /^Plugin registration failed: not-bundle$/u },
      { label: 'unexpected-package', error: { code: 'unexpected-package' }, output: /^unexpected-package$/u, message: /^Plugin registration failed: unexpected-package$/u },
      { label: 'ambiguous-install', error: { code: 'ambiguous-install' }, output: /^ambiguous-install$/u, message: /^Plugin registration failed: ambiguous-install$/u },
      {
        label: 'incompatible-version',
        error: {
          code: 'incompatible-version',
          incompatible: [{ name: '@acme/todo-panel', version: '1.0.0', runtimeVersion: '0.3.0-rc.4', requirements: { 'engines.dsh': '>=0.4.0' } }],
        },
        output: /incompatible: @acme\/todo-panel@1\.0\.0 needs engines\.dsh >=0\.4\.0 \(running DSH 0\.3\.0-rc\.4\)/u,
        message: /incompatible-version; incompatible: @acme\/todo-panel@1\.0\.0 needs engines\.dsh >=0\.4\.0 \(running DSH 0\.3\.0-rc\.4\)/u,
      },
      {
        label: 'unsupported-platform',
        error: { code: 'unsupported-platform', platforms: ['darwin', 'linux'] },
        output: /supported platforms: darwin, linux/u,
        message: /unsupported-platform; supported platforms: darwin, linux/u,
      },
    ]
    for (const { label, error, output, message } of cases) {
      const dir = pluginDir(join(tempBase(), label))
      const { manager, listBundles } = makeManager({
        install: async () => ({
          changed: false,
          application: 'failed',
          stage: 'install',
          target: dir,
          error,
        }),
      })

      const events = await install(dir, manager, fakeRunner().run)

      expect(labels(events), label).toEqual([
        'deps:start', 'deps:ok', 'build:start', 'build:ok',
        'register:start', 'register:failed', 'done:false',
      ])
      const failed = stage(events, 'register', 'failed')
      expect(failed.output, label).toMatch(output)
      const done = doneOf(events)
      expect(done, label).toMatchObject({ ok: false, code: 'register-failed', name: '@acme/todo-panel', directory: dir })
      expect(done.message, label).toMatch(message)
      expect(listBundles, label).not.toHaveBeenCalled()
    }
  })

  it('converts a thrown registration error into register-failed with its message', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const { manager, listBundles } = makeManager({
      install: () => {
        throw new Error('profile lock is held by another process')
      },
    })

    const events = await install(dir, manager, fakeRunner().run)

    expect(labels(events)).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', 'register:failed', 'done:false'])
    expect(stage(events, 'register', 'failed').output).toBe('profile lock is held by another process')
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'register-failed',
      message: 'Plugin registration failed: profile lock is held by another process',
    })
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('reports a manager-cancelled installation as cancelled without verifying', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const { manager, listBundles } = makeManager({
      install: async () => ({ changed: false, application: 'cancelled', stage: 'install', target: dir }),
    })

    const events = await install(dir, manager, fakeRunner().run)

    expect(labels(events)).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', 'register:failed', 'done:false'])
    expect(stage(events, 'register', 'failed').detail).toBe('Plugin registration was cancelled')
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'cancelled',
      name: '@acme/todo-panel',
      directory: dir,
      message: 'Installation was cancelled by the plugin manager',
    })
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('treats restart-required as saved success and skips the observable check', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const { manager, installBundle, listBundles } = makeManager({
      install: async () => applied({ application: 'restart-required', restartReason: 'no-hmr' }),
    })
    const runner = fakeRunner()

    const events = await install(dir, manager, runner.run)

    // All four stages still appear, so the panel can render a complete run; verify only
    // says the change is waiting for a restart, because the bundle is not observable yet.
    expect(labels(events)).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', 'register:ok', 'verify:start', 'verify:ok', 'done:true'])
    expect(stage(events, 'register', 'ok').detail).toMatch(/restart/iu)
    expect(stage(events, 'verify', 'ok').detail).toMatch(/restart/iu)
    expect(installBundle).toHaveBeenCalledWith(dir, { enabled: true })
    expect(listBundles).not.toHaveBeenCalled()
    expect(doneOf(events)).toEqual({
      kind: 'done',
      ok: true,
      name: '@acme/todo-panel',
      directory: dir,
      restartRequired: true,
      message: 'Plugin @acme/todo-panel installed; takes effect after DSH restarts',
    })
  })

  it('treats an overridden or unknown application as a failed registration, not a restart success', async () => {
    // Only `restart-required` saved the change without applying it. `overridden` (or a
    // value from a future platform) is not a live install: claiming success with a
    // restart hint would promise an activation the manager never made.
    for (const application of ['overridden', 'mystery'] as const) {
      const dir = pluginDir(join(tempBase(), 'pkg'))
      const { manager, installBundle, listBundles } = makeManager({
        install: async () => applied({ application: application as InstallChangeResult['application'] }),
      })

      const events = await install(dir, manager, fakeRunner().run)

      expect(labels(events), application).toEqual([
        'deps:start', 'deps:ok', 'build:start', 'build:ok',
        'register:start', 'register:failed', 'done:false',
      ])
      const failed = stage(events, 'register', 'failed')
      expect(failed.detail, application).toBe('Plugin registration failed')
      expect(failed.output, application).toContain(application)
      const done = doneOf(events)
      expect(done, application).toMatchObject({ ok: false, code: 'register-failed', name: '@acme/todo-panel', directory: dir })
      expect(done.message, application).toContain(`application "${application}"`)
      expect(done, application).not.toHaveProperty('restartRequired')
      expect(installBundle, application).toHaveBeenCalledWith(dir, { enabled: true })
      expect(listBundles, application).not.toHaveBeenCalled()
    }
  })

  it('fails verification for every way the bundle can fail to be observable', async () => {
    const cases: { label: string, list: InstallManager['listBundles'], reason: RegExp, includes?: string[] }[] = [
      { label: 'not-listed', list: async () => [], reason: /not listed after installation/u },
      { label: 'other-bundle-listed', list: async () => [{ name: '@acme/other', enabled: true }], reason: /not listed after installation/u },
      { label: 'not-enabled', list: async () => [{ name: '@acme/todo-panel', enabled: false }], reason: /installed but not enabled/u },
      {
        label: 'listed-with-error',
        list: async () => [{ name: '@acme/todo-panel', enabled: true, error: { code: 'incompatible-version', diagnostic: 'requires DSH >=0.4' } }],
        reason: /requires DSH >=0\.4/u,
        includes: ['incompatible-version', 'requires DSH >=0.4'],
      },
      {
        label: 'listed-with-incompatible',
        list: async () => [{
          name: '@acme/todo-panel',
          enabled: true,
          error: {
            code: 'incompatible-version',
            incompatible: [{ name: '@acme/todo-panel', version: '1.0.0', runtimeVersion: '0.3.0-rc.4', requirements: { 'engines.dsh': '>=0.4.0' } }],
          },
        }],
        reason: /incompatible-version/u,
        includes: ['@acme/todo-panel@1.0.0', '>=0.4.0', '0.3.0-rc.4'],
      },
      {
        label: 'listed-with-platforms',
        list: async () => [{
          name: '@acme/todo-panel',
          enabled: true,
          error: { code: 'unsupported-platform', platforms: ['darwin'] },
        }],
        reason: /supported platforms: darwin/u,
        includes: ['unsupported-platform', 'darwin'],
      },
      {
        label: 'listing-rejected',
        list: async () => {
          throw new Error('profile manifest unreadable')
        },
        reason: /profile manifest unreadable/u,
      },
      { label: 'listing-not-an-array', list: async () => null as never, reason: /no bundle listing/u },
    ]
    for (const { label, list, reason, includes = [] } of cases) {
      const dir = pluginDir(join(tempBase(), label))
      const { manager, installBundle, listBundles } = makeManager({ list })

      const events = await install(dir, manager, fakeRunner().run)

      expect(labels(events), label).toEqual([
        'deps:start', 'deps:ok', 'build:start', 'build:ok',
        'register:start', 'register:ok',
        'verify:start', 'verify:failed', 'done:false',
      ])
      const failed = stage(events, 'verify', 'failed')
      expect(failed.detail, label).toMatch(reason)
      // The reason also rides in the stage output tail, where the panel renders a
      // failed stage's output next to a failed command's log.
      expect(failed.output, label).toMatch(reason)
      const done = doneOf(events)
      expect(done, label).toMatchObject({ ok: false, code: 'verify-failed', name: '@acme/todo-panel', directory: dir })
      expect(done.message, label).toMatch(reason)
      expect(done.message, label).toMatch(/^Verification failed: /u)
      for (const piece of includes) {
        expect(failed.output, `${label}: output must carry ${piece}`).toContain(piece)
        expect(done.message, `${label}: message must carry ${piece}`).toContain(piece)
      }
      expect(installBundle, label).toHaveBeenCalledWith(dir, { enabled: true })
      expect(listBundles, label).toHaveBeenCalledWith({ names: ['@acme/todo-panel'] })
    }
  })

  it('cancels before the first command when the signal is already aborted', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const controller = new AbortController()
    controller.abort()
    const runner = fakeRunner()
    const { manager, installBundle, listBundles } = makeManager()

    const events = await install(dir, manager, runner.run, controller.signal)

    expect(labels(events)).toEqual(['done:false'])
    // The manifest is still read for the display name; nothing is spawned or changed.
    expect(doneOf(events)).toEqual({
      kind: 'done',
      ok: false,
      name: '@acme/todo-panel',
      directory: dir,
      code: 'cancelled',
      message: 'Installation was cancelled',
    })
    expect(runner.calls).toHaveLength(0)
    expect(installBundle).not.toHaveBeenCalled()
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('cancels before the next stage when the caller aborts after deps, after build or on register start', async () => {
    // The pre-stage abort check is the last chance to stop before the next command and,
    // crucially, before `installBundle` is called: a cancel that lands after build but
    // before register must not touch the profile at all, and a cancel delivered while
    // the register row is being shown must still stop before the manager is called.
    const points: {
      abortOn: InstallStage
      abortStatus: 'start' | 'ok'
      expectedLabels: string[]
      expectedArgs: string[][]
    }[] = [
      {
        abortOn: 'deps',
        abortStatus: 'ok',
        expectedLabels: ['deps:start', 'deps:ok', 'done:false'],
        expectedArgs: [['install', '--ignore-workspace']],
      },
      {
        abortOn: 'build',
        abortStatus: 'ok',
        expectedLabels: ['deps:start', 'deps:ok', 'build:start', 'build:ok', 'done:false'],
        expectedArgs: [['install', '--ignore-workspace'], ['build']],
      },
      {
        abortOn: 'register',
        abortStatus: 'start',
        expectedLabels: ['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', 'done:false'],
        expectedArgs: [['install', '--ignore-workspace'], ['build']],
      },
    ]
    for (const { abortOn, abortStatus, expectedLabels, expectedArgs } of points) {
      const dir = pluginDir(join(tempBase(), 'pkg'))
      const controller = new AbortController()
      const runner = fakeRunner()
      const { manager, installBundle, listBundles } = makeManager()
      const events: InstallEvent[] = []

      for await (const event of runInstall({ directory: dir }, packageRoot, manager, controller.signal, { runCommand: runner.run })) {
        events.push(event)
        if (event.kind === 'stage' && event.stage === abortOn && event.status === abortStatus) controller.abort()
      }

      expect(labels(events), abortOn).toEqual(expectedLabels)
      expect(doneOf(events), abortOn).toMatchObject({ ok: false, code: 'cancelled', name: '@acme/todo-panel', directory: dir })
      // Only the stages completed before the abort ran; register never started.
      expect(runner.calls.map((call) => call.args), abortOn).toEqual(expectedArgs)
      expect(installBundle, abortOn).not.toHaveBeenCalled()
      expect(listBundles, abortOn).not.toHaveBeenCalled()
    }
  })

  it('cancels an in-flight command and still closes with exactly one done event', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const controller = new AbortController()
    let release: ((result: InstallCommandResult) => void) | undefined
    let markStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    let seen: InstallCommandRequest | undefined
    const runner: InstallCommandRunner = (request) => {
      seen = request
      markStarted?.()
      return new Promise<InstallCommandResult>((resolve) => {
        release = resolve
      })
    }
    const { manager, installBundle, listBundles } = makeManager()
    const iterator = runInstall({ directory: dir }, packageRoot, manager, controller.signal, { runCommand: runner })[Symbol.asyncIterator]()

    const first = await iterator.next()
    expect(first.value).toMatchObject({ kind: 'stage', stage: 'deps', status: 'start' })
    expect(first.done).toBe(false)

    const second = iterator.next()
    await started
    // The runner receives the caller's signal, which is what kills the real child…
    expect(seen?.signal).toBe(controller.signal)
    controller.abort()
    const settled = await second

    // …so the stage is not reported as failed and no further stage runs.
    expect(settled.value).toEqual({
      kind: 'done',
      ok: false,
      name: '@acme/todo-panel',
      directory: dir,
      code: 'cancelled',
      message: 'Installation was cancelled',
    })
    // The abandoned command settling late must not append events or throw.
    release?.({ ok: true, output: 'late output' })
    const end = await iterator.next()
    expect(end.done).toBe(true)
    expect(installBundle).not.toHaveBeenCalled()
    expect(listBundles).not.toHaveBeenCalled()
  })

  it('waits for the registering manager and reports its real outcome even after the caller aborts', async () => {
    // Once `installBundle` starts, the manager owns the change and may still apply it.
    // Racing the caller's abort against that call and reporting "cancelled" would lie
    // about an install that went live, so the pipeline must wait and report the real
    // application: applied → verify + ok, restart-required → ok + restartRequired,
    // failed → register-failed, cancelled → done cancelled.
    const scenarios: {
      label: string
      result: InstallChangeResult
      tail: string[]
      verify: boolean
      done: (dir: string) => Partial<InstallDoneEvent>
    }[] = [
      {
        label: 'applied',
        result: applied(),
        tail: ['register:ok', 'verify:start', 'verify:ok', 'done:true'],
        verify: true,
        done: (dir) => ({ ok: true, name: '@acme/todo-panel', directory: dir, message: 'Plugin @acme/todo-panel installed and enabled' }),
      },
      {
        label: 'restart-required',
        result: applied({ application: 'restart-required', restartReason: 'no-hmr' }),
        tail: ['register:ok', 'verify:start', 'verify:ok', 'done:true'],
        verify: false,
        done: (dir) => ({ ok: true, name: '@acme/todo-panel', directory: dir, restartRequired: true }),
      },
      {
        label: 'failed',
        result: applied({
          changed: false,
          application: 'failed',
          error: { code: 'operation-error', diagnostic: 'profile lock lost' },
        }),
        tail: ['register:failed', 'done:false'],
        verify: false,
        done: () => ({ ok: false, code: 'register-failed' }),
      },
      {
        label: 'cancelled',
        result: applied({ changed: false, application: 'cancelled' }),
        tail: ['register:failed', 'done:false'],
        verify: false,
        done: () => ({ ok: false, code: 'cancelled' }),
      },
    ]

    for (const scenario of scenarios) {
      const dir = pluginDir(join(tempBase(), 'pkg'))
      const controller = new AbortController()
      let release: ((result: InstallChangeResult) => void) | undefined
      let markStarted: (() => void) | undefined
      const started = new Promise<void>((resolve) => {
        markStarted = resolve
      })
      const { manager, installBundle, listBundles } = makeManager({
        install: () => {
          markStarted?.()
          return new Promise<InstallChangeResult>((resolve) => {
            release = resolve
          })
        },
      })
      const runner = fakeRunner()
      const iterator = runInstall({ directory: dir }, packageRoot, manager, controller.signal, { runCommand: runner.run })[Symbol.asyncIterator]()

      const seen: InstallEvent[] = []
      for (;;) {
        const next = await iterator.next()
        if (next.done === true) break
        seen.push(next.value)
        if (next.value.kind === 'stage' && next.value.stage === 'register' && next.value.status === 'start') break
      }
      expect(labels(seen), scenario.label).toEqual(['deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start'])

      const pending = iterator.next()
      await started
      controller.abort()
      // The generator must still be awaiting the manager, not closing with "cancelled".
      const state = await Promise.race([
        pending.then(() => 'settled' as const),
        new Promise<'waiting'>((resolve) => {
          setTimeout(() => resolve('waiting'), 50)
        }),
      ])
      expect(state, `${scenario.label}: abort must not pre-empt the manager call`).toBe('waiting')

      release?.(scenario.result)
      for (let next = await pending; next.done !== true; next = await iterator.next()) seen.push(next.value)

      expect(labels(seen), scenario.label).toEqual([
        'deps:start', 'deps:ok', 'build:start', 'build:ok', 'register:start', ...scenario.tail,
      ])
      const done = doneOf(seen)
      expect(done, scenario.label).toMatchObject(scenario.done(dir))
      if (scenario.label !== 'restart-required') {
        expect(done, scenario.label).not.toHaveProperty('restartRequired')
      }
      expect(installBundle, scenario.label).toHaveBeenCalledWith(dir, { enabled: true })
      if (scenario.verify) {
        expect(listBundles, scenario.label).toHaveBeenCalledWith({ names: ['@acme/todo-panel'] })
      } else {
        expect(listBundles, scenario.label).not.toHaveBeenCalled()
      }
      if (scenario.label === 'failed') {
        expect(done.message).toContain('profile lock lost')
        expect(done.message).toContain('operation-error')
      }
    }
  })

  it('never rejects: an unexpected throw becomes a done install-failed event', async () => {
    const { manager, installBundle } = makeManager()
    // A request that throws on its first field access: nothing in the pipeline can
    // handle it, so the outer guard must still close the stream with a done event.
    const hostile = new Proxy({}, {
      get() {
        throw new Error('unexpected request access')
      },
    }) as InstallRequest

    const events = await collect(runInstall(hostile, packageRoot, manager, live(), { runCommand: fakeRunner().run }))

    expect(labels(events)).toEqual(['done:false'])
    const done = doneOf(events)
    expect(done).toMatchObject({ ok: false, code: 'install-failed', name: '', directory: '' })
    expect(done.message).toContain('unexpected request access')
    expect(installBundle).not.toHaveBeenCalled()
  })
})

describe('runPnpmCommand (default runner)', () => {
  it('runs the executable without a shell and merges stdout and stderr into a bounded tail', async () => {
    const base = tempBase()
    // A directory name with a space and an argument with a shell metacharacter: both
    // must arrive as single argv entries, which is what `execFile` without a shell buys.
    const dir = pluginDir(join(base, 'pkg with space'))
    const log = join(base, 'calls.log')
    const script = fakeExecutable(base, 'fake-pnpm', [
      'printf \'%s\\n\' "$(pwd -P)" "$@" >> "$FAKE_PNPM_LOG"',
      'if [ "$1" = "big" ]; then',
      '  printf \'%s\' "$2"',
      '  exit 0',
      'fi',
      'if [ "$1" = "fail" ]; then',
      '  echo "stdout before failure"',
      '  echo "stderr before failure" >&2',
      '  exit 7',
      'fi',
      'echo "ok: $1"',
      'echo "warn: $1" >&2',
      'echo "marker: ${FAKE_PNPM_MARKER:-none}"',
    ].join('\n'))

    await withEnv({ FAKE_PNPM_LOG: log }, async () => {
      const ok = await runPnpmCommand({ command: script, args: ['install', 'with space; echo not-a-shell'], cwd: dir, timeoutMs: 10_000, signal: live() })
      expect(ok.ok).toBe(true)
      // stdout and stderr are merged into one output tail.
      expect(ok.output).toContain('ok: install')
      expect(ok.output).toContain('warn: install')
      // The child really ran in the generated directory and received the argument intact.
      expect(readFileSync(log, 'utf8').trimEnd().split('\n')).toEqual([dir, 'install', 'with space; echo not-a-shell'])

      const failed = await runPnpmCommand({ command: script, args: ['fail'], cwd: dir, timeoutMs: 10_000, signal: live() })
      expect(failed.ok).toBe(false)
      expect(failed.output).toContain('stdout before failure')
      expect(failed.output).toContain('stderr before failure')

      // Output beyond 4000 characters is cut to the useful tail, not passed through.
      const longArg = `${'x'.repeat(5000)}END-OF-OUTPUT`
      const big = await runPnpmCommand({ command: script, args: ['big', longArg], cwd: dir, timeoutMs: 10_000, signal: live() })
      expect(big.ok).toBe(true)
      expect(big.output).toHaveLength(4000)
      expect(big.output.endsWith('END-OF-OUTPUT')).toBe(true)

      // Launcher environment overrides are merged over the Host environment, so
      // `ELECTRON_RUN_AS_NODE` and the bundled PATH reach the child without dropping HOME.
      const overlaid = await runPnpmCommand({
        command: script,
        args: ['install'],
        cwd: dir,
        timeoutMs: 10_000,
        signal: live(),
        env: { FAKE_PNPM_MARKER: 'from-launcher' },
      })
      expect(overlaid.ok).toBe(true)
      expect(overlaid.output).toContain('marker: from-launcher')
    })
  }, 15_000)

  it('kills the child process when the signal aborts', async () => {
    const base = tempBase()
    const dir = pluginDir(join(base, 'pkg'))
    const pidFile = join(base, 'child.pid')
    // `exec sleep` replaces the shell, so the recorded pid is the process that must die.
    const script = fakeExecutable(base, 'slow-pnpm', [
      'printf \'%s\\n\' "$$" > "$FAKE_PNPM_PID"',
      'exec sleep 30',
    ].join('\n'))

    await withEnv({ FAKE_PNPM_PID: pidFile }, async () => {
      const controller = new AbortController()
      const pending = runPnpmCommand({ command: script, args: ['install'], cwd: dir, timeoutMs: 60_000, signal: controller.signal })
      await vi.waitFor(() => {
        expect(existsSync(pidFile)).toBe(true)
      }, { timeout: 5_000 })
      const pid = Number(readFileSync(pidFile, 'utf8').trim())
      expect(Number.isInteger(pid) && pid > 0).toBe(true)
      try {
        controller.abort()
        const outcome = await pending
        expect(outcome.ok).toBe(false)
        // The child is really gone, not merely abandoned to finish its sleep.
        await vi.waitFor(() => {
          expect(() => process.kill(pid, 0)).toThrow()
        }, { timeout: 5_000 })
      } finally {
        try {
          process.kill(pid, 'SIGKILL')
        } catch {
          // Already gone.
        }
      }
    })
  }, 15_000)
})

describe('StarterService.install', () => {
  it('is a stream Remote method whose parameters survive source-mode reflection', () => {
    // The gateway parses parameter names from the method source; destructuring or a
    // default would leave it unable to reflect `request` and `signal`.
    expect(typeof StarterService.prototype.install).toBe('function')
    expect(StarterService.prototype.install.toString()).toMatch(/install\(request, signal\)/u)
  })

  it('refuses with plugin-manager-unavailable when the context has no plugin manager', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const service = new StarterService(new Context())

    const events = await collect(service.install({ directory: dir }, live()))

    expect(labels(events)).toEqual(['done:false'])
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'plugin-manager-unavailable',
      name: '@acme/todo-panel',
      directory: dir,
    })
  })

  it('runs the whole pipeline through the launcher pnpm and protects the active profile roots from the context', async () => {
    const base = tempBase()
    const dir = pluginDir(join(base, 'pkg'))
    const log = join(base, 'pnpm.log')
    // The launcher's active profile roots: deliberately not under ~/.dsh, while the
    // environment below points somewhere else entirely, so only profileContext can
    // protect these two directories.
    const home = join(base, 'active-home')
    const profileDir = join(base, 'active-profile')
    // A scripted pnpm: proves the launcher invocation reached a real child process in
    // the generated directory, with `install` and `build` appended to the launcher args.
    const script = fakeExecutable(base, 'fake-pnpm', [
      'printf \'%s\\n\' "$(pwd -P)" "$@" >> "$FAKE_PNPM_LOG"',
      'for arg in "$@"; do',
      '  case "$arg" in',
      '    install) echo "fake pnpm: install"; exit 0 ;;',
      '    build) echo "fake pnpm: build"; exit 0 ;;',
      '  esac',
      'done',
      'echo "unexpected args: $*" >&2',
      'exit 2',
    ].join('\n'))
    const ctx = new Context()
    // The Desktop app supplies its bundled pnpm and the active profile roots through
    // `profileContext`; the service must read them structurally and hand them on.
    ctx.provide('profileContext', {
      dir: profileDir,
      home,
      packageManager: {
        command: script,
        args: ['--expose-internals', '/runtime/pnpm.mjs'],
        env: { FAKE_PNPM_LOG: log },
      },
    })
    const { manager, installBundle, listBundles } = makeManager()
    ctx.provide('pluginManager', manager)
    const service = new StarterService(ctx)

    const events = await collect(service.install({ directory: dir }, live()))

    expect(labels(events)).toEqual([
      'deps:start', 'deps:ok', 'build:start', 'build:ok',
      'register:start', 'register:ok', 'verify:start', 'verify:ok', 'done:true',
    ])
    expect(doneOf(events)).toEqual({
      kind: 'done',
      ok: true,
      name: '@acme/todo-panel',
      directory: dir,
      message: 'Plugin @acme/todo-panel installed and enabled',
    })
    // Both pnpm runs executed in the generated directory with the launcher prefix, and
    // deps ignored any parent workspace so the generated plugin installs standalone.
    const expectedCalls = [
      dir, '--expose-internals', '/runtime/pnpm.mjs', 'install', '--ignore-workspace',
      dir, '--expose-internals', '/runtime/pnpm.mjs', 'build',
    ]
    expect(readFileSync(log, 'utf8').trimEnd().split('\n')).toEqual(expectedCalls)
    expect(installBundle).toHaveBeenCalledWith(dir, { enabled: true })
    expect(listBundles).toHaveBeenCalledWith({ names: ['@acme/todo-panel'] })

    // The launcher's roots protect the active profile and its DSH home: a symlink into
    // the profile is refused on its canonical path, and the environment variables point
    // elsewhere so they cannot be what refused these targets.
    const inProfile = pluginDir(join(profileDir, 'my-plugin'))
    const inHome = pluginDir(join(home, 'shared', 'my-plugin'))
    const profileLink = join(base, 'profile-link')
    symlinkSync(profileDir, profileLink)
    await withEnv({ DSH_HOME: join(base, 'env-home'), DSH_PROFILE_DIR: join(base, 'env-profile') }, async () => {
      for (const target of [profileDir, home, inProfile, inHome, join(profileLink, 'my-plugin')]) {
        const refused = await collect(service.install({ directory: target }, live()))
        expect(labels(refused), target).toEqual(['done:false'])
        expect(doneOf(refused), target).toMatchObject({
          ok: false,
          code: 'directory-not-allowed',
          name: '',
          directory: canonicalPath(target),
        })
      }
      // scaffold uses the same roots: a new plugin cannot be generated into the profile
      // or the DSH home, and nothing is created there.
      for (const target of [join(profileDir, 'new-plugin'), join(home, 'new-plugin')]) {
        const result = await service.scaffold({ name: '@acme/inside-protected-root', directory: target }, live())
        expect(result.ok, target).toBe(false)
        expect(result.code, target).toBe('directory-not-allowed')
        expect(existsSync(target), target).toBe(false)
      }
    })
    // The boundary refusals never reached pnpm or the manager.
    expect(readFileSync(log, 'utf8').trimEnd().split('\n')).toEqual(expectedCalls)
    expect(installBundle).toHaveBeenCalledTimes(1)
    expect(listBundles).toHaveBeenCalledTimes(1)

    // Without profile roots (`profileContext` present but without dir/home), the
    // environment variables remain the fallback for both boundaries.
    await withEnv({ DSH_HOME: home, DSH_PROFILE_DIR: profileDir }, async () => {
      const fallbackCtx = new Context()
      fallbackCtx.provide('profileContext', {})
      const fallback = new StarterService(fallbackCtx)
      for (const target of [inProfile, inHome]) {
        const refused = await collect(fallback.install({ directory: target }, live()))
        expect(labels(refused), target).toEqual(['done:false'])
        expect(doneOf(refused), target).toMatchObject({
          ok: false,
          code: 'directory-not-allowed',
          name: '',
          directory: canonicalPath(target),
        })
      }
    })
  })

  it('looks the plugin manager up through the context before running pnpm', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const ctx = new Context()
    const controller = new AbortController()
    let read = false
    // The getter fires during the pipeline's structural check; aborting there proves
    // the manager object from `ctx.get('pluginManager')` reached the pipeline, and
    // that no command is spawned once the caller has cancelled.
    const manager = {
      get installBundle() {
        read = true
        controller.abort()
        return async () => applied()
      },
      listBundles: async () => [],
    }
    ctx.provide('pluginManager', manager as unknown as InstallManager)
    const service = new StarterService(ctx)

    const events = await collect(service.install({ directory: dir }, controller.signal))

    expect(read).toBe(true)
    expect(labels(events)).toEqual(['deps:start', 'done:false'])
    expect(doneOf(events)).toMatchObject({ ok: false, code: 'cancelled', name: '@acme/todo-panel', directory: dir })
    expect(events.some((event) => event.kind === 'stage' && event.status === 'failed')).toBe(false)
  })

  it('closes with a cancelled done event when the gateway signal is already aborted', async () => {
    const dir = pluginDir(join(tempBase(), 'pkg'))
    const service = new StarterService(new Context())
    const controller = new AbortController()
    controller.abort()

    const events = await collect(service.install({ directory: dir }, controller.signal))

    expect(labels(events)).toEqual(['done:false'])
    expect(doneOf(events)).toMatchObject({ ok: false, code: 'cancelled', name: '@acme/todo-panel', directory: dir })
  })

  it('refuses a directory with no generated plugin without touching pnpm', async () => {
    const service = new StarterService(new Context())
    const missing = join(tempBase(), 'missing')

    const events = await collect(service.install({ directory: missing }, live()))

    expect(labels(events)).toEqual(['done:false'])
    expect(doneOf(events)).toMatchObject({
      ok: false,
      code: 'not-generated',
      name: '',
      directory: canonicalPath(missing),
    })
  })
})
