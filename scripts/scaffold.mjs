#!/usr/bin/env node
/**
 * Scaffold a new plugin from this starter.
 *
 * Two shapes, one command:
 *
 *   node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin
 *   node scripts/scaffold.mjs ../my-daemon  --name @me/my-daemon --host-only
 *
 * What it guarantees (the acceptance checks in ROADMAP.md):
 * - every identity string that must agree is rewritten: the npm name, the client
 *   bundle id, `PACKAGE_NAME`, the composition row, the locale namespace and the tab
 *   kind. `test/assembly.test.ts` fails in the generated package if one drifts;
 * - `--host-only` produces a package with no browser half at all (no `src/client`,
 *   no `dsh.client`, no client build) plus a Host smoke check;
 * - `--verify` runs install + test + build + smoke inside the generated directory, so
 *   "it generated" is never mistaken for "it works".
 *
 * The copy excludes `node_modules`, `lib`, `coverage` and `.git`; `pnpm-lock.yaml`
 * travels along so the first install stays fast, and pnpm prunes whatever the new
 * shape no longer needs.
 */
import { execFile } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')

/** Directory names that never travel into a generated package. */
const EXCLUDED_DIRS = new Set(['node_modules', 'lib', 'coverage', '.git', '.turbo', 'tmp'])
/** File names that never travel. */
const EXCLUDED_FILES = new Set(['.DS_Store'])

/** Files rewritten by the identity pass (missing ones are skipped). */
const TEXT_EXTENSIONS = ['.md', '.json', '.ts', '.tsx', '.yml', '.yaml', '.mjs']

/** Deleted outright in the host-only shape. */
const HOST_ONLY_REMOVE = [
  'src/client',
  'test/dom',
  'test/locales.test.ts',
  'test/platform-contract.test.ts',
  'scripts/smoke-client.mjs',
]

/** devDependencies only the browser half needs. */
const CLIENT_ONLY_DEPS = [
  '@deepseek-ai/dsh-client-ui-commands',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@testing-library/react',
  '@types/react',
  'jsdom',
  'lightningcss',
  'react',
  'react-dom',
]

/** Parse `--flag value` pairs and bare flags. */
function parseArgs(argv) {
  const options = { verify: false, hostOnly: false }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--verify') { options.verify = true; continue }
    if (token === '--host-only') { options.hostOnly = true; continue }
    if (token === '--name') { options.name = argv[++index]; continue }
    if (token === '--title') { options.title = argv[++index]; continue }
    if (token === '--out') { options.out = argv[++index]; continue }
    if (token === '--help' || token === '-h') { options.help = true; continue }
    if (token.startsWith('-')) throw new Error(`unknown flag: ${token}`)
    if (options.out === undefined) options.out = token
    else throw new Error(`unexpected argument: ${token}`)
  }
  return options
}

/** npm-acceptable package name: optional scope, lowercase, no spaces. */
function assertValidName(name) {
  const pattern = /^(?:@[a-z0-9][a-z0-9-._~]*\/)?[a-z0-9][a-z0-9-._~]*$/u
  if (!pattern.test(name)) {
    throw new Error(`"${name}" is not a valid npm package name (lowercase, optional @scope/, no spaces)`)
  }
}

/** Bare package name without the scope; also the locale namespace and tab kind. */
function bareName(name) {
  return name.split('/').pop()
}

/** Recursively list files under `dir`, skipping the excluded names. */
async function listFiles(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const absolute = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue
      files.push(...await listFiles(absolute, base))
      continue
    }
    if (EXCLUDED_FILES.has(entry.name)) continue
    files.push(absolute)
  }
  return files
}

/** Replace every occurrence of `from` with `to` in one file, reporting the count. */
async function rewrite(file, from, to) {
  const before = await readFile(file, 'utf8')
  if (!before.includes(from)) return 0
  const count = before.split(from).length - 1
  await writeFile(file, before.split(from).join(to))
  return count
}

/**
 * Starter-only tooling: the generator and its guard test describe THIS repository,
 * not the plugin being generated, so they are dropped from the copy.
 */
const STARTER_ONLY_FILES = ['scripts/scaffold.mjs', 'test/scaffold.test.ts']

/** The source package's tab kind, which is also its composition row id. */
async function readSourceSlug(dir) {
  try {
    const shared = await readFile(join(dir, 'src/shared.ts'), 'utf8')
    return /TAB_KIND = '([^']+)'/u.exec(shared)?.[1]
  } catch {
    return undefined
  }
}

/** Rewrite identity strings across the generated tree. */
async function rewriteIdentity(dir, { from, to }) {
  const oldBare = bareName(from)
  const newBare = bareName(to)
  const oldSlug = await readSourceSlug(dir)
  const report = new Map()
  for (const file of await listFiles(dir)) {
    if (!TEXT_EXTENSIONS.some((extension) => file.endsWith(extension))) continue
    const relative = file.slice(dir.length + 1)
    // Order matters: the full npm name contains the bare name, and the bare name
    // contains the tab-kind slug, so each pass only sees the token it owns.
    let count = await rewrite(file, from, to)
    if (oldBare !== newBare) count += await rewrite(file, oldBare, newBare)
    if (oldSlug !== undefined && oldSlug !== newBare) count += await rewrite(file, oldSlug, newBare)
    if (count > 0) report.set(relative, count)
  }
  return report
}

/**
 * Remove the starter's provenance sentences: a generated package must not claim it
 * was distilled from another project, and must not carry the author's repository URL.
 */
const ORIGIN_PATTERNS = [
  [/It is the\s+distilled scaffolding of[\s\S]*?the domain logic\./u,
    'It was generated from a DSH plugin template; replace the demo logic with your own.'],
  [/它是\s*\[`dsh-workspace-explorer`\][\s\S]*?后的脚手架。/u,
    '它由一个 DSH 插件模板生成,把示例逻辑换成你自己的即可。'],
  // LICENSE keeps the original MIT notice (attribution must survive); the README
  // footer is cosmetic, so a generated package should not claim the starter author.
  [/MIT © (\d{4}) \S+/u, 'MIT © $1 <your name>'],
]

/** Trusted-publishing notes name the source owner; a generated repo names a placeholder. */
const WORKFLOW_PATTERNS = [
  [/owner `[^`]+`, the repository name/u, 'owner `<owner>`, the repository name'],
]

/**
 * A generated package must not inherit the starter's own release history: its
 * ROADMAP and CHANGELOG describe this template, not the plugin being built.
 */
async function dropStarterDocs(dir) {
  for (const file of ['ROADMAP.md', 'CHANGELOG.md']) {
    await rm(resolve(dir, file), { force: true })
  }
  await editJson(resolve(dir, 'package.json'), (manifest) => {
    manifest.files = manifest.files.filter((entry) => entry !== 'ROADMAP.md')
  })
}

/** Apply the origin scrubbing to the generated docs and workflows. */
async function scrubOrigin(dir) {
  const targets = [
    ['README.md', ORIGIN_PATTERNS],
    ['README.zh.md', ORIGIN_PATTERNS],
    ['.github/workflows/publish.yml', WORKFLOW_PATTERNS],
  ]
  for (const [file, patterns] of targets) {
    const path = resolve(dir, file)
    if (!existsSync(path)) continue
    let text = await readFile(path, 'utf8')
    for (const [pattern, replacement] of patterns) text = text.replace(pattern, replacement)
    await writeFile(path, text)
  }
}

/** The host-only build config: one ESM entry, no browser bundle, no CSS pipeline. */
const HOST_ONLY_TSDWN = (name) => `/**
 * tsdown build: the Host half only (\`lib/index.js\`, plain-node ESM).
 *
 * A host-only plugin has no browser bundle, so this config stays small: one entry,
 * platform packages kept external, and the standard-decorator lowering the Host half
 * needs because rolldown/oxc and esbuild do not downlevel \`@Remote\`.
 */
import type { UserConfig } from 'tsdown'
import ts from 'typescript'

/** Must match \`package.json\` \`name\` and \`src/shared.ts\` \`PACKAGE_NAME\`. */
const ID = '${name}'

const TYPESCRIPT_MODULE = /^[^?]*\\.[cm]?tsx?(?:\\?|$)/
const DECORATOR_SYNTAX = /^\\s*@[A-Za-z_$][\\w$]*/mu

/** Lower standard TypeScript decorators before bundling. */
const standardDecorators = {
  name: 'dsh-standard-decorators',
  transform: {
    filter: { id: TYPESCRIPT_MODULE },
    handler(code: string, id: string) {
      if (!TYPESCRIPT_MODULE.test(id) || !DECORATOR_SYNTAX.test(code)) return
      const file = id.replace(/\\?.*$/su, '')
      const result = ts.transpileModule(code, {
        fileName: file,
        compilerOptions: {
          target: ts.ScriptTarget.ES2024,
          module: ts.ModuleKind.ESNext,
          sourceMap: true,
        },
      })
      return {
        code: result.outputText.replace(/\\n?\\/\\/# sourceMappingURL=.*$/mu, '\\n'),
        map: result.sourceMapText,
      }
    },
  },
}

const node: UserConfig = {
  name: ID,
  entry: ['src/index.ts'],
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2022',
  fixedExtension: false,
  dts: false,
  // Platform packages are resolved by the DSH runtime from the install tree, not by
  // this package. Bundling them would duplicate protocol objects (especially the
  // Typert identity used by the gateway).
  deps: {
    neverBundle: [
      '@deepseek-ai/cordis',
      '@deepseek-ai/dsh-typert-protocol',
      '@deepseek-ai/schemastery',
    ],
  },
  plugins: [standardDecorators],
  // Never clean \`lib\`: \`tsc -p tsconfig.build.json\` writes \`lib/types\` after tsdown.
  clean: false,
}

export default [node]
`

/** The host-only Vitest config: one node project, decorators lowered first. */
const HOST_ONLY_VITEST = `import { defineConfig } from 'vitest/config'
import ts from 'typescript'

/**
 * Downlevel standard TypeScript decorators before esbuild sees them.
 *
 * Vitest transforms TS with esbuild, which does not understand \`@Remote\`. Without
 * this pre-transform, importing \`src/host/remote.ts\` is a syntax error.
 */
const standardDecorators = {
  name: 'dsh-standard-decorators',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!id.endsWith('.ts') || !/^\\s*@[A-Za-z_$][\\w$]*/mu.test(code)) return undefined
    const result = ts.transpileModule(code, {
      fileName: id,
      compilerOptions: { target: ts.ScriptTarget.ES2024, module: ts.ModuleKind.ESNext, sourceMap: true },
    })
    return { code: result.outputText.replace(/\\n?\\/\\/# sourceMappingURL=.*$/mu, '\\n'), map: result.sourceMapText }
  },
}

export default defineConfig({
  plugins: [standardDecorators],
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
})
`

/** The host-only smoke check: load the built bundle and run `apply()` for real. */
const HOST_ONLY_SMOKE = `/**
 * Post-build smoke check for a host-only bundle.
 *
 * It answers the two questions a build cannot:
 * 1. does \`lib/index.js\` load as ESM with the plugin shape the Loader expects?
 * 2. does \`apply()\` run against a real Cordis context without throwing?
 *
 * It is not a replacement for installing into a profile; it catches the wiring
 * mistakes that would otherwise only show up as "the plugin row stays inactive".
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const module_ = await import(pathToFileURL(resolve(root, 'lib/index.js')).href)
const plugin = module_.default

if (typeof plugin !== 'object' || plugin === null || typeof plugin.apply !== 'function') {
  throw new Error('lib/index.js must default-export { apply } (or a service class)')
}
if (typeof module_.Config !== 'function') {
  throw new Error('lib/index.js must export Config when apply() takes settings')
}

const ctx = new Context()
plugin.apply(ctx, module_.Config({}))
console.log(\`ok: \${manifest.name} host bundle loads, Config resolves, and apply() ran on a Cordis context\`)
`

/** Rewrite one JSON file with a mutator. */
async function editJson(file, mutate) {
  const value = JSON.parse(await readFile(file, 'utf8'))
  mutate(value)
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`)
}

/** Turn the copied tree into a host-only package. */
async function makeHostOnly(dir, { name, title }) {
  for (const path of HOST_ONLY_REMOVE) await rm(resolve(dir, path), { recursive: true, force: true })

  await editJson(resolve(dir, 'package.json'), (manifest) => {
    delete manifest.dsh.client
    delete manifest.exports['./client']
    delete manifest.peerDependencies.react
    for (const dependency of CLIENT_ONLY_DEPS) delete manifest.devDependencies[dependency]
    manifest.description = `${title} — Host-only DSH plugin (no browser half).`
    manifest.scripts.smoke = 'node scripts/smoke-host.mjs'
  })

  await writeFile(resolve(dir, 'tsdown.config.ts'), HOST_ONLY_TSDWN(name))
  await writeFile(resolve(dir, 'vitest.config.ts'), HOST_ONLY_VITEST)
  await writeFile(resolve(dir, 'scripts/smoke-host.mjs'), HOST_ONLY_SMOKE)

  // The README describes the two halves; a host-only package has one. Replace the
  // file tree and drop the browser bullets rather than leaving a lying document.
  for (const file of ['README.md', 'README.zh.md']) {
    const path = resolve(dir, file)
    if (!existsSync(path)) continue
    let text = await readFile(path, 'utf8')
    text = text.replace(/```\nsrc\/[\s\S]*?```/u, `\`\`\`
src/
  index.ts            Host entry: Config + one service
  host/config.ts      live settings reads (volatile getters)
  host/remote.ts      Typert Remote service
  host/request.ts     dependency-free request validation (unit tested)
  shared.ts           names + wire types
test/                 unit cases (request, config, host service, assembly)
locale/{en,zh}.json   Plugin Manager title/description
icon.svg              exported as ./icon
scripts/smoke-host.mjs
cordis.patch.yml      composition row
tsdown.config.ts      host (ESM) build
\`\`\``)
    text = text.replace(/^- \*\*Both halves wired for real work\*\*[\s\S]*?\n\n/u,
      '- **Host only** — one Host entry with `Config` (live-editable, persisted) and a Typert Remote service; no browser half, no client bundle.\n\n')
    // The Chinese README is generated from its own copy, not translated at build time.
    text = text.replace(/^- \*\*两半都接好[\s\S]*?\n\n/u,
      '- **只有 Host 半区** — 一个带 `Config`(可热改、持久化)的 Host 入口和一个 Typert Remote 服务;没有浏览器端,也没有 client bundle。\n\n')
    // Remaining sections describe the two-half starter; say so instead of rewriting prose.
    const banner = '> **Host-only variant.** This package has no browser half: ignore the client-bundle sections below.\n\n'
    text = text.replace(/^(# [^\n]*\n\n)/u, `$1${banner}`)
    await writeFile(path, text)
  }
}

/** Run the generated package's own checks. */
async function verify(dir) {
  const steps = ['install', 'test', 'typecheck', 'build', 'smoke']
  for (const step of steps) {
    const args = step === 'install' ? ['install', '--ignore-workspace'] : ['run', step]
    process.stdout.write(`  ${step}… `)
    try {
      await run('pnpm', args, { cwd: dir, maxBuffer: 32 * 1024 * 1024 })
      console.log('ok')
    } catch (error) {
      console.log('FAILED')
      throw new Error(`\`pnpm ${args.join(' ')}\` failed in ${dir}\n${error.stdout ?? ''}${error.stderr ?? ''}`)
    }
  }
}

/** Entry point. */
async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help || options.name === undefined || options.out === undefined) {
    console.log(`Usage: node scripts/scaffold.mjs <out-dir> --name @scope/name [--title "Display title"] [--host-only] [--verify]

  <out-dir>        empty or nonexistent directory to generate into
  --name           the new npm package name (also drives the locale namespace and tab kind)
  --title          human title used in generated docs (default: the bare package name)
  --host-only      generate a Host-only plugin: no src/client, no dsh.client, no client build
  --verify         run pnpm install/test/typecheck/build/smoke in the generated directory`)
    process.exit(options.help ? 0 : 1)
  }

  const out = resolve(options.out)
  assertValidName(options.name)

  const current = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8')).name
  if (current === options.name) throw new Error('the new name equals the source package name')
  if (existsSync(out)) {
    const entries = await readdir(out)
    if (entries.length > 0) throw new Error(`${out} is not empty`)
  }

  const title = options.title ?? bareName(options.name)
  await mkdir(out, { recursive: true })
  await cp(ROOT, out, {
    recursive: true,
    filter: (source) => {
      const name = source.slice(source.lastIndexOf('/') + 1)
      return !EXCLUDED_DIRS.has(name) && !EXCLUDED_FILES.has(name)
    },
  })

  for (const path of STARTER_ONLY_FILES) await rm(resolve(out, path), { force: true })

  const rewritten = await rewriteIdentity(out, { from: current, to: options.name })

  // A generated package must not point at the starter's repository.
  await editJson(resolve(out, 'package.json'), (manifest) => {
    delete manifest.repository
    delete manifest.homepage
    delete manifest.bugs
    manifest.description = options.hostOnly
      ? `${title} — Host-only DSH plugin (no browser half).`
      : `${title} — DSH plugin built from the starter template.`
  })

  await scrubOrigin(out)
  await dropStarterDocs(out)
  if (options.hostOnly) await makeHostOnly(out, { name: options.name, title })

  const touched = [...rewritten.keys()].sort()
  console.log(`generated ${options.name} in ${out}`)
  console.log(`  shape: ${options.hostOnly ? 'host-only' : 'host + browser'}`)
  console.log(`  identity rewritten in ${touched.length} file(s): ${touched.join(', ')}`)

  if (options.verify) {
    console.log('verifying:')
    await verify(out)
  } else {
    console.log(`  next: cd ${out} && pnpm install && pnpm test && pnpm build && pnpm smoke`)
  }
}

main().catch((error) => {
  console.error(`scaffold failed: ${error.message}`)
  process.exit(1)
})
