#!/usr/bin/env node
/**
 * Install-layer preflight: prove the plugin actually mounts.
 *
 * `pnpm test` proves the code; `pnpm smoke` proves the bundle loads. Neither proves the
 * two things that produce "nothing appears and nothing throws" in a real profile:
 *
 * 1. `cordis.patch.yml` parses and the row composes — a missing quote in the scoped
 *    package name kills `dsh web` at boot;
 * 2. the package is installed under the name the manifest claims — a mismatch mounts
 *    nothing.
 *
 * It runs against a throwaway `DSH_HOME`, so no profile of yours is touched, and it
 * deletes that directory afterwards either way.
 *
 * Usage: pnpm preflight [--skip-build] [--keep]
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const ROOT = resolve(import.meta.dirname, '..')
const PROFILE = 'preflight'

/** Run a command, returning its stdout; rethrows with the captured output on failure. */
async function capture(command, args, env = process.env) {
  try {
    const { stdout } = await run(command, args, { cwd: ROOT, env, maxBuffer: 32 * 1024 * 1024 })
    return stdout
  } catch (error) {
    throw new Error(
      `\`${command} ${args.join(' ')}\` failed\n${error.stdout ?? ''}${error.stderr ?? ''}`.trim(),
    )
  }
}

/** Main. */
async function main() {
  const argv = process.argv.slice(2)
  const skipBuild = argv.includes('--skip-build')
  const keep = argv.includes('--keep')

  const manifest = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
  const patch = await readFile(join(ROOT, 'cordis.patch.yml'), 'utf8')
  // The row id the composition must contain is the id declared in the patch (and the
  // plugin's exported `name`); reading it here keeps the check honest if either moves.
  const slug = /^\s*-\s*id:\s*['"]?([^'"\s]+)['"]?\s*$/mu.exec(patch)?.[1]
  if (slug === undefined) throw new Error('cordis.patch.yml must declare a row id')

  const cli = await capture('dsh', ['--version']).then((out) => out.trim())
  console.log(`dsh ${cli} · ${manifest.name}`)

  if (!skipBuild) {
    process.stdout.write('  build… ')
    await capture('pnpm', ['build'])
    console.log('ok')
  }
  if (!existsSync(join(ROOT, 'lib/index.js'))) {
    throw new Error('lib/index.js is missing; run `pnpm build` first (or drop --skip-build)')
  }

  const home = await mkdtemp(join(tmpdir(), 'dsh-preflight-'))
  const env = { ...process.env, DSH_HOME: home }
  try {
    process.stdout.write('  install into a throwaway profile… ')
    await capture('dsh', ['plugin', '--profile', PROFILE, 'add', '-w', `file:${ROOT}`], env)
    console.log('ok')

    process.stdout.write('  compose the profile… ')
    const dump = await capture('dsh', ['--profile', PROFILE, '--dump-config'], env)
    // The patch row is what `dsh web` reads at boot; a silent mismatch here is the
    // difference between a plugin that mounts and one that never appears.
    if (!dump.includes(`id: ${slug}`)) throw new Error(`--dump-config has no row \`id: ${slug}\``)
    if (!dump.includes(manifest.name)) throw new Error(`--dump-config does not name ${manifest.name}`)
    console.log('ok')

    console.log(`preflight ok: ${manifest.name} installs and composes as row \`${slug}\``)
  } finally {
    if (keep) console.log(`  kept: DSH_HOME=${home}`)
    else await rm(home, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`preflight failed: ${error.message}`)
  process.exit(1)
})
