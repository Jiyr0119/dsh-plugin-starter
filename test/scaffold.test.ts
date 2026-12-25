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
import ts from 'typescript'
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

/** Syntax diagnostics of a generated TypeScript file; `[]` means it parses cleanly. */
function tsDiagnostics(file: string): string[] {
  const result = ts.transpileModule(text(file), {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  })
  return (result.diagnostics ?? []).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
}

/** Case count the generated package really carries (the scaffold's own cases do not travel). */
function countCases(dir: string): number {
  let total = 0
  for (const file of walk(dir)) {
    if (!/\.test\.[cm]?tsx?$/u.test(file)) continue
    total += [...text(file).matchAll(/(?:^|\n)[ \t]*(?:it|test)(?:\.(?:each|skip|todo|fails|concurrent))?\(/gu)].length
  }
  return total
}

/** Every path the README file tree claims, with `{a,b}` alternatives expanded. */
function treePaths(readme: string): string[] {
  const block = /```\n(src\/[\s\S]*?)```/u.exec(readme)?.[1] ?? ''
  const paths: string[] = []
  let directory = ''
  for (const line of block.split('\n')) {
    const match = /^(\s*)(\S+)/u.exec(line)
    if (match === null) continue
    const [, indent, name] = match
    if (indent.length === 0) {
      if (name.endsWith('/')) { directory = name; paths.push(name) } else { directory = ''; paths.push(name) }
      continue
    }
    if (directory !== '') paths.push(`${directory}${name}`)
  }
  const expanded: string[] = []
  for (const path of paths) {
    const braces = /\{([^}]+)\}/u.exec(path)
    if (braces === null) { expanded.push(path); continue }
    for (const option of braces[1].split(',')) expanded.push(path.replace(braces[0], option))
  }
  return expanded
}

/** Paths a clean template must never contain: the starter demo, Remote service, install pipeline and generator. */
const CLEAN_ABSENT = [
  'src/client',
  'src/host',
  'src/shared.ts',
  'test/dom',
  'test/host-install.test.ts',
  'docs',
  'ROADMAP.md',
  'CHANGELOG.md',
  'scripts/scaffold.mjs',
  'scripts/smoke-client.mjs',
  'scripts/templates',
  'pnpm-lock.yaml',
]

/** Paths a clean template must keep: its own source/tests plus the build and quality scaffolding. */
const CLEAN_PRESENT = [
  'src/index.ts',
  'test/plugin.test.ts',
  'test/identity.test.ts',
  'scripts/smoke-host.mjs',
  'scripts/preflight.mjs',
  'scripts/check-build.mjs',
  'scripts/compat.mjs',
  'cordis.patch.yml',
  'icon.svg',
  'LICENSE',
  '.gitignore',
  'tsconfig.json',
  'tsconfig.build.json',
  'tsdown.config.ts',
  'vitest.config.ts',
  '.github/workflows/ci.yml',
  '.github/workflows/compat.yml',
  '.github/workflows/publish.yml',
]

/** Wording that would mean a clean package still describes the starter, its generator or the install flow. */
const STARTER_RESIDUE = [
  'dsh-plugin-starter',
  'jiyr0119',
  'Install into DSH',
  'step 05',
  'Step 05',
  '第 05 步',
  '五步',
  'install pipeline',
  'installBundle',
  'listBundles',
  'Remote',
  'Typert',
  'generator',
  '生成器',
  'starter',
  'Starter',
  'ROADMAP',
  'CHANGELOG',
  'checklist',
]

/**
 * Assert a generated clean package is self-contained: no starter/demo/generator paths,
 * no starter identity or install-flow wording in any file, and README trees that list
 * real paths (in both languages).
 */
function expectCleanTemplate(out: string): void {
  for (const path of CLEAN_ABSENT) {
    expect(existsSync(join(out, path)), `${path} must not travel into a clean template`).toBe(false)
  }
  for (const path of CLEAN_PRESENT) {
    expect(existsSync(join(out, path)), `${path} must travel into a clean template`).toBe(true)
  }
  for (const file of walk(out)) {
    if (!/\.(md|json|ts|tsx|ya?ml|mjs)$/u.test(file)) continue
    // LICENSE keeps the original MIT notice; the lockfile is not part of a plain
    // generation at all (the first `pnpm install` resolves the clean tree).
    if (file.endsWith('LICENSE')) continue
    const body = text(file)
    for (const stale of STARTER_RESIDUE) {
      expect(body, `${file} still says ${stale}`).not.toContain(stale)
    }
  }
  for (const readme of ['README.md', 'README.zh.md']) {
    const paths = treePaths(text(join(out, readme)))
    expect(paths.length, `${readme} needs a file tree`).toBeGreaterThan(10)
    for (const path of paths) expect(existsSync(join(out, path)), `${readme} tree claims ${path}`).toBe(true)
  }
}

/** Starter-only paths the clean panel must never contain. */
const PANEL_ABSENT = [
  'src/host/install.ts',
  'src/host/scaffold.ts',
  'src/host/inspect.ts',
  'src/host/request.ts',
  'src/host/config.ts',
  'test/host-service.test.ts',
  'test/host-install.test.ts',
  'test/inspect.test.ts',
  'test/scaffold.test.ts',
  'test/assembly.test.ts',
  'test/guards.test.ts',
  'test/client-slots.test.ts',
  'test/platform-contract.test.ts',
  'test/dom/css-injection.test.tsx',
  'docs',
  'ROADMAP.md',
  'CHANGELOG.md',
  'scripts/scaffold.mjs',
  'scripts/templates',
  'pnpm-lock.yaml',
]

/** Paths the clean panel must keep: both halves, their tests, and the build/quality scaffolding. */
const PANEL_PRESENT = [
  'src/index.ts',
  'src/shared.ts',
  'src/host/remote.ts',
  'src/client/index.tsx',
  'src/client/remote.ts',
  'src/client/panel.tsx',
  'src/client/panel.module.css',
  'src/client/locales.ts',
  'src/client/register-slot.ts',
  'src/client/css-modules.d.ts',
  'test/host.test.ts',
  'test/remote.test.ts',
  'test/identity.test.ts',
  'test/locales.test.ts',
  'test/style.test.ts',
  'test/client.test.ts',
  'test/dom/panel.test.tsx',
  'test/dom/setup.ts',
  'scripts/smoke-client.mjs',
  'scripts/smoke-host.mjs',
  'scripts/preflight.mjs',
  'scripts/check-build.mjs',
  'scripts/compat.mjs',
  'cordis.patch.yml',
  'icon.svg',
  'LICENSE',
  '.gitignore',
  'tsconfig.json',
  'tsconfig.build.json',
  'tsdown.config.ts',
  'vitest.config.ts',
  '.github/workflows/ci.yml',
  '.github/workflows/compat.yml',
  '.github/workflows/publish.yml',
]

/**
 * Wording and identifiers that would mean the clean panel still carries the starter's
 * demo, its sample Remote methods or its install/generator flow. `Remote` and `Typert`
 * are absent from this list on purpose: a panel is a Host + client plugin, so a Host
 * Remote method and a Typert namespace are its subject, not residue.
 */
const PANEL_RESIDUE = [
  'dsh-plugin-starter',
  'jiyr0119',
  'STARTER_NAMESPACE',
  'STARTER_CONTRIBUTION',
  'starter',
  'Starter',
  'plugin-starter',
  'Install into DSH',
  'step 05',
  'Step 05',
  '第 05 步',
  '五步',
  'install pipeline',
  'installBundle',
  'listBundles',
  'listInstalled',
  'runScaffold',
  'runInstall',
  'inspectInstalled',
  'scanInstalled',
  'WatchTick',
  'ScaffoldRequest',
  'ScaffoldResult',
  'InstallEvent',
  'InstalledList',
  'ContractFinding',
  'scaffold',
  'generator',
  '生成器',
  'ROADMAP',
  'CHANGELOG',
  'checklist',
]

/**
 * Assert a generated clean panel is self-contained: no starter demo/generator paths, no
 * starter identity or install-flow wording, no unreplaced placeholder in any file, and
 * README trees that list real paths (in both languages).
 */
function expectCleanPanelTemplate(out: string): void {
  for (const path of PANEL_ABSENT) {
    expect(existsSync(join(out, path)), `${path} must not travel into the panel template`).toBe(false)
  }
  for (const path of PANEL_PRESENT) {
    expect(existsSync(join(out, path)), `${path} must travel into the panel template`).toBe(true)
  }
  for (const file of walk(out)) {
    if (!/\.(md|json|ts|tsx|ya?ml|mjs|css)$/u.test(file)) continue
    // LICENSE keeps the original MIT notice; the lockfile is not part of a plain
    // generation at all (the first `pnpm install` resolves the clean tree).
    if (file.endsWith('LICENSE')) continue
    const body = text(file)
    for (const stale of PANEL_RESIDUE) expect(body, `${file} still says ${stale}`).not.toContain(stale)
    expect(body, `${file} has an unreplaced placeholder`).not.toMatch(/\{\{[A-Z][A-Z_]*\}\}/u)
  }
  for (const readme of ['README.md', 'README.zh.md']) {
    const paths = treePaths(text(join(out, readme)))
    expect(paths.length, `${readme} needs a file tree`).toBeGreaterThan(20)
    for (const path of paths) expect(existsSync(join(out, path)), `${readme} tree claims ${path}`).toBe(true)
  }
}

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
    // A generated package must not pin the template's Remote namespace with a bare
    // literal: the scaffold rewrites the STARTER_NAMESPACE constant, never a string in
    // an assertion. A literal here made every freshly generated plugin fail its own
    // panel test after the namespace-derived rewrite.
    const generatedPanelTest = text(join(out, 'test/dom/panel.test.tsx'))
    expect(generatedPanelTest).toContain('STARTER_NAMESPACE')
    expect(generatedPanelTest).not.toMatch(/namespace === ['"]starter['"]/u)
    // The display metadata travels with the generated plugin, including the detail
    // document the page that Plugin Manager shows without activating the plugin.
    expect(existsSync(join(out, 'docs/DETAIL.md'))).toBe(true)
    expect(existsSync(join(out, 'docs/DETAIL.zh.md'))).toBe(true)
    expect(existsSync(join(out, 'docs/preview.svg'))).toBe(true)
    const meta = JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { detail?: string } }
    expect(meta.meta.detail).toBe('docs/DETAIL.md')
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

  it('generates a package that speaks for itself', () => {
    const out = generate(['--name', '@acme/todo-panel', '--title', 'Todo Panel'])
    const readme = text(join(out, 'README.md'))
    const readmeZh = text(join(out, 'README.zh.md'))
    const manifest = JSON.parse(text(join(out, 'package.json'))) as {
      scripts: Record<string, string>
      files: string[]
    }
    const meta = JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { title: string } }
    const dictionary = text(join(out, 'src/client/locales.ts'))
    const cases = countCases(out)

    // The display identity follows --title: manager metadata and every locale label.
    expect(meta.meta.title).toBe('Todo Panel')
    expect(JSON.parse(text(join(out, 'locale/zh.json'))).meta.title).toBe('Todo Panel')
    const tabTitles = [...dictionary.matchAll(/'tab\.title': '([^']*)'/gu)].map((match) => match[1])
    expect(tabTitles).toHaveLength(8)
    expect(new Set(tabTitles)).toEqual(new Set(['Todo Panel']))
    expect(dictionary).toContain("'command.label': 'Todo Panel'")
    expect(readme).toContain('**Todo Panel**')

    // D3: the generated package has no generator, so its Plugin Manager copy cannot
    // promise one and cannot count five steps (step 05 disappears with the generator).
    const enDescription = JSON.parse(text(join(out, 'locale/en.json'))).meta.description as string
    const zhDescription = JSON.parse(text(join(out, 'locale/zh.json'))).meta.description as string
    expect(enDescription).not.toMatch(/generator|five steps|step 05/iu)
    expect(zhDescription).not.toMatch(/生成器|五步|第 05 步/u)
    expect(enDescription).toMatch(/four steps/iu)
    expect(zhDescription).toContain('四步')
    expect(readme).not.toMatch(/step 05/iu)
    expect(readme).not.toMatch(/A new plugin from the panel/u)
    expect(readmeZh).not.toMatch(/第 05 步|五步/u)
    expect(readmeZh).not.toMatch(/不离开 DSH 就能生成/u)
    // A script whose file did not travel must not survive either.
    expect(manifest.scripts.scaffold).toBeUndefined()
    expect(manifest.files).not.toContain('ROADMAP.md')

    // The template's own identity, screenshots and self-references are gone.
    for (const [file, body] of [['README.md', readme], ['README.zh.md', readmeZh]] as const) {
      for (const stale of [
        'Plugin Starter',
        'Plugin starter',
        '插件起步模板',
        '起步模板',
        'Start a new plugin from this one',
        '从本模板生成新插件',
        'docs/images/',
        'scripts/scaffold.mjs',
        'test/scaffold.test.ts',
      ]) {
        expect(body, `${file} still says ${stale}`).not.toContain(stale)
      }
    }
    expect(existsSync(join(out, 'docs/images'))).toBe(false)

    // U5: the tab-title fallback must come from the dictionary, never a literal.
    for (const file of walk(out)) {
      if (!/src\/.*\.tsx?$/u.test(file)) continue
      expect(text(file), `${file} keeps a hardcoded 'Starter' fallback`).not.toContain("'Starter'")
    }

    // U6: nothing in the generated package may point at the generator or its own test.
    for (const file of walk(out)) {
      if (!/\.(md|ts|tsx|mjs|json|ya?ml)$/u.test(file)) continue
      const body = text(file)
      expect(body, `${file} still points at scripts/scaffold.mjs`).not.toContain('scripts/scaffold.mjs')
      expect(body, `${file} still points at test/scaffold.test.ts`).not.toContain('test/scaffold.test.ts')
    }

    // The file tree lists real paths, and the case count is the generated one.
    const paths = treePaths(readme)
    expect(paths.length).toBeGreaterThan(5)
    for (const path of paths) {
      expect(existsSync(join(out, path)), `README tree claims ${path}`).toBe(true)
    }
    expect(cases).toBeGreaterThan(0)
    expect(readme).toContain(`test/                 ${cases} unit + DOM + contract cases`)
    expect(readmeZh).toContain(`test/                 ${cases} 个单元 + DOM + 契约用例`)
  })

  // A generated plugin has no repository of its own: the starter's Star ask (panel row,
  // styles, locale keys, README CTA and its test) must not travel into the copy.
  it("keeps the starter's own Star ask out of generated packages", () => {
    const full = generate(['--name', '@acme/star-free'])
    const hostOnly = generate(['--name', '@acme/star-free-host', '--host-only'])

    for (const [label, dir] of [['full', full], ['host-only', hostOnly]] as const) {
      for (const file of ['README.md', 'README.zh.md']) {
        const body = text(join(dir, file))
        for (const stale of ['starter-star', '★ Give a Star', '给你一颗 Star', '顺手留颗 Star', 'star.ask', 'star.cta']) {
          expect(body, `${label} ${file} still carries the starter Star ask`).not.toContain(stale)
        }
        expect(body, `${label} ${file} still points at the starter repository`).not.toMatch(/Jiyr0119/u)
      }
    }
    expect(text(join(full, 'README.md'))).not.toContain('test/dom/star.test.tsx')

    // The full shape copies the starter's sources; the Star row, its styles, its locale
    // keys and its starter-only test are stripped there too.
    expect(existsSync(join(full, 'test/dom/star.test.tsx'))).toBe(false)
    const panel = text(join(full, 'src/client/panel.tsx'))
    expect(panel).not.toMatch(/starter-star|star\.(?:ask|cta)|Jiyr0119|dsh-plugin-starter/u)
    expect(tsDiagnostics(join(full, 'src/client/panel.tsx'))).toEqual([])
    const css = text(join(full, 'src/client/panel.module.css'))
    expect(css).not.toMatch(/starter-star/u)
    expect(css).not.toMatch(/\.star(?:Ask|Link)?\b/u)
    const locales = text(join(full, 'src/client/locales.ts'))
    expect(locales).not.toMatch(/starter-star|star\.(?:ask|cta)|★ Give a Star/u)
  })

  // The sidebar guide page is the only surface that lists a plugin; a generated package
  // that lost the entry would only be reachable by typing a command nobody knows.
  it('keeps the sidebar guide entry that makes the plugin findable', () => {
    const out = generate(['--name', '@acme/guide-panel', '--title', 'Guide Panel'])
    const client = text(join(out, 'src/client/index.tsx'))
    expect(client).toContain('guide: [')
    expect(client).toMatch(/icon:\s*[A-Za-z_$][\w$]*/u)

    const dictionary = text(join(out, 'src/client/locales.ts'))
    const titles = [...dictionary.matchAll(/'guide\.title': '([^']*)'/gu)].map((match) => match[1])
    const descriptions = [...dictionary.matchAll(/'guide\.description': '([^']*)'/gu)].map((match) => match[1])
    expect(titles).toHaveLength(8)
    expect(descriptions).toHaveLength(8)
    expect(new Set(titles)).toEqual(new Set(['Guide Panel']))
    expect(descriptions.every((value) => (value ?? '').trim().length > 0)).toBe(true)
    // The entry names the command, so the guide row and the slash command cannot drift.
    expect(client).toContain('id: COMMAND_NAME')
  })

  it('keeps the template screenshots only when asked', () => {
    const out = generate(['--name', '@acme/shot', '--screenshots'])
    expect(existsSync(join(out, 'docs/images/panel-en.webp'))).toBe(true)
    expect(text(join(out, 'README.md'))).toContain('## Screenshots')
    expect(text(join(out, 'README.zh.md'))).toContain('## 截图')
  })

  it('gives every generated plugin its own Remote namespace and command', () => {
    const first = generate(['--name', '@acme/alpha-panel'])
    const second = generate(['--name', '@acme/beta-panel'])

    expect(text(join(first, 'src/shared.ts'))).toContain("STARTER_NAMESPACE = 'acmeAlphaPanel'")
    expect(text(join(first, 'src/shared.ts'))).toContain("COMMAND_NAME = 'acme-alpha-panel'")
    expect(text(join(second, 'src/shared.ts'))).toContain("STARTER_NAMESPACE = 'acmeBetaPanel'")
    expect(text(join(second, 'src/shared.ts'))).toContain("COMMAND_NAME = 'acme-beta-panel'")
    // `remote.<namespace>` is the composed service key the tab injects; it must follow.
    expect(text(join(first, 'src/client/index.tsx'))).toContain("'remote.acmeAlphaPanel'")

    // Two plugins from this template would otherwise fight over `remote.starter` and
    // `/starter`, which the platform treats as global.
    for (const dir of [first, second]) {
      for (const file of walk(dir)) {
        if (!/\.(md|json|ts|tsx|ya?ml|mjs)$/u.test(file)) continue
        const body = text(file)
        expect(body, `${file} still hardcodes remote.starter`).not.toContain('remote.starter')
        expect(body, `${file} still hardcodes /starter`).not.toMatch(/\/starter\b/u)
      }
    }
  })

  it('does not collide two scopes that reduce to the same bare name', () => {
    // `@a/todo-panel` and `@b/todo.panel` both used to derive `todoPanel`.
    const dotted = generate(['--name', '@a/todo-panel'])
    const hyphen = generate(['--name', '@b/todo.panel'])
    const namespaceOf = (dir: string): string => /STARTER_NAMESPACE = '([^']+)'/u.exec(text(join(dir, 'src/shared.ts')))?.[1] ?? ''
    const commandOf = (dir: string): string => /COMMAND_NAME = '([^']+)'/u.exec(text(join(dir, 'src/shared.ts')))?.[1] ?? ''

    expect(namespaceOf(dotted)).not.toBe(namespaceOf(hyphen))
    expect(commandOf(dotted)).not.toBe(commandOf(hyphen))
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
    // D3: the copy and the README must describe the shape that was generated, not the
    // template: a host-only package has no tab, command, browser bundle or detail page.
    const enMeta = JSON.parse(text(join(out, 'locale/en.json'))).meta as { description: string }
    const zhMeta = JSON.parse(text(join(out, 'locale/zh.json'))).meta as { description: string }
    expect(enMeta.description).not.toMatch(/\btabs?\b|command|generator|right sidebar/iu)
    expect(zhMeta.description).not.toMatch(/标签页|命令|生成器/u)
    expect(enMeta.description).toMatch(/Host-only/iu)
    for (const [file, body] of [['README.md', text(join(out, 'README.md'))], ['README.zh.md', text(join(out, 'README.zh.md'))]] as const) {
      for (const stale of ['DETAIL.md', 'DETAIL.zh.md', 'preview.svg', 'meta.detail', 'docs/images/', 'lib/client.js', 'Step 05', 'step 05', 'five numbered steps']) {
        expect(body, `${file} still references ${stale}`).not.toContain(stale)
      }
      expect(body, `${file} must say the shape has no browser half`).toMatch(/Host-only|仅 Host|没有浏览器|no browser half/iu)
    }
    // No browser panel means no panel illustration: the detail document and its
    // `meta.detail` declaration are removed together, so the page falls back to the
    // README instead of showing a Retry error.
    expect(existsSync(join(out, 'docs/DETAIL.md'))).toBe(false)
    expect(existsSync(join(out, 'docs/DETAIL.zh.md'))).toBe(false)
    expect(existsSync(join(out, 'docs/preview.svg'))).toBe(false)
    for (const locale of ['en', 'zh']) {
      const meta = JSON.parse(text(join(out, 'locale', `${locale}.json`))) as { meta: { detail?: string } }
      expect(meta.meta.detail, `${locale} meta.detail must go with the document`).toBeUndefined()
    }
    // The screenshots show a right-sidebar tab this shape does not have, so both the
    // images and the section that embeds them go.
    expect(existsSync(join(out, 'docs/images'))).toBe(false)

    // U5: the tab-title fallback must come from the dictionary, never a literal.
    for (const file of walk(out)) {
      if (!/src\/.*\.tsx?$/u.test(file)) continue
      expect(text(file), `${file} keeps a hardcoded 'Starter' fallback`).not.toContain("'Starter'")
    }

    // U6: nothing in the generated package may point at the generator or its own test.
    for (const file of walk(out)) {
      if (!/\.(md|ts|tsx|mjs|json|ya?ml)$/u.test(file)) continue
      const body = text(file)
      expect(body, `${file} still points at scripts/scaffold.mjs`).not.toContain('scripts/scaffold.mjs')
      expect(body, `${file} still points at test/scaffold.test.ts`).not.toContain('test/scaffold.test.ts')
    }
    expect(text(join(out, 'README.md'))).not.toContain('## Screenshots')
    expect(text(join(out, 'README.md'))).not.toContain('docs/images/')
    expect(text(join(out, 'README.zh.md'))).not.toContain('## 截图')
    expect(text(join(out, 'README.zh.md'))).not.toContain('docs/images/')
    // The browser bullet goes too; the rest of the checklist still applies.
    expect(text(join(out, 'README.md'))).not.toContain('Both halves wired for real work')
    expect(text(join(out, 'README.zh.md'))).not.toContain('两半都接好')
    // The host half and the metadata that the Plugin Manager reads both survive.
    expect(existsSync(join(out, 'src/host/remote.ts'))).toBe(true)
    expect(existsSync(join(out, 'locale/en.json'))).toBe(true)
    expect(existsSync(join(out, 'icon.svg'))).toBe(true)
    // The starter lockfile described the removed client dependencies; keeping it made
    // `pnpm install --frozen-lockfile` fail in the generated CI, so it goes and the
    // workflows stop requiring it until the first local install writes a fresh one.
    expect(existsSync(join(out, 'pnpm-lock.yaml'))).toBe(false)
    for (const workflow of ['ci.yml', 'publish.yml']) {
      expect(text(join(out, '.github/workflows', workflow)), workflow).not.toContain('--frozen-lockfile')
    }
  })

  it('generates the command template as a clean Host-only plugin', () => {
    const out = generate(['--name', '@acme/echo', '--title', 'Echo command', '--template', 'command'])
    const manifest = JSON.parse(text(join(out, 'package.json'))) as {
      name: string
      description: string
      engines?: { dsh?: string }
      exports: Record<string, unknown>
      files: string[]
      scripts: Record<string, string>
      devDependencies: Record<string, string>
      dsh: { bundle?: { patch?: string }, client?: unknown }
    }
    const source = text(join(out, 'src/index.ts'))

    // Identity: the package name, the derived slash command and the composition row.
    expect(manifest.name).toBe('@acme/echo')
    expect(manifest.description).toContain('/acme-echo')
    expect(manifest.dsh.bundle?.patch).toBe('./cordis.patch.yml')
    expect(manifest.dsh.client).toBeUndefined()
    expect(source).toContain("export const COMMAND_NAME = 'acme-echo'")
    expect(source).toContain("export const inject = ['commands']")
    expect(source).toContain('ctx.effect(() => ctx.commands.register({')
    expect(source).toContain('handler: ({ rawInput }): CommandResult')
    expect(source).toContain(': CommandResult')
    expect(text(join(out, 'cordis.patch.yml'))).toContain("id: 'acme-echo'")
    expect(text(join(out, 'cordis.patch.yml'))).toContain("name: '@acme/echo'")

    // The clean shape: no browser half, starter demo, Remote/install code, docs,
    // release history, generator or starter template sources.
    expectCleanTemplate(out)
    // Quality scaffolding stays wired: every script has a target and the platform
    // packages are devDependencies (the cordis peer aside), never runtime dependencies.
    for (const script of ['build', 'test', 'typecheck', 'smoke', 'check:build', 'compat', 'preflight']) {
      expect(manifest.scripts[script], `script ${script}`).toBeTypeOf('string')
    }
    expect(manifest.scripts.smoke).toBe('node scripts/smoke-host.mjs')
    expect(manifest.scripts.scaffold).toBeUndefined()
    expect(manifest.devDependencies['@deepseek-ai/dsh-commands']).toBe('0.3.0-rc.5')
    expect(manifest.devDependencies['@deepseek-ai/cordis']).toBe('~4.2.1')
    expect(manifest.devDependencies['@deepseek-ai/dsh-tools']).toBeUndefined()
    expect(manifest.engines?.dsh).toBeTypeOf('string')
    expect(text(join(out, 'tsdown.config.ts'))).toContain("const ID = '@acme/echo'")
    expect(text(join(out, 'tsdown.config.ts'))).toContain("'@deepseek-ai/dsh-commands'")

    // Display identity: the title and the derived command reach both locales and both
    // READMEs; no meta.detail means Plugin Manager falls back to the README.
    const en = JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { title: string, description: string, detail?: string } }
    const zh = JSON.parse(text(join(out, 'locale/zh.json'))) as { meta: { title: string, description: string, detail?: string } }
    expect(en.meta.title).toBe('Echo command')
    expect(zh.meta.title).toBe('Echo command')
    expect(en.meta.description).toContain('/acme-echo')
    expect(zh.meta.description).toContain('/acme-echo')
    expect(en.meta.detail).toBeUndefined()
    expect(zh.meta.detail).toBeUndefined()
    for (const file of ['README.md', 'README.zh.md']) {
      const body = text(join(out, file))
      expect(body.split('\n')[0], `${file} title`).toBe('# Echo command')
      expect(body, `${file} names the command`).toContain('/acme-echo')
      expect(body, `${file} names the package`).toContain('@acme/echo')
    }
    // The example handler is covered by a behavior test and the identity guard runs too.
    expect(text(join(out, 'test/plugin.test.ts'))).toContain('Echo: hello')
    expect(text(join(out, 'test/identity.test.ts'))).toContain("from '../src/index'")
  })

  it('generates the tool template as a clean Host-only plugin', () => {
    const out = generate(['--name', '@acme/echo', '--title', 'Echo tool', '--template', 'tool'])
    const manifest = JSON.parse(text(join(out, 'package.json'))) as {
      name: string
      description: string
      engines?: { dsh?: string }
      scripts: Record<string, string>
      devDependencies: Record<string, string>
      dsh: { bundle?: { patch?: string }, client?: unknown }
    }
    const source = text(join(out, 'src/index.ts'))

    // Identity: the package name, the derived Agent tool and the composition row.
    expect(manifest.name).toBe('@acme/echo')
    expect(manifest.description).toContain('acme_echo')
    expect(manifest.dsh.bundle?.patch).toBe('./cordis.patch.yml')
    expect(manifest.dsh.client).toBeUndefined()
    expect(source).toContain("import { defineTool } from '@deepseek-ai/dsh-tools'")
    expect(source).toContain("export const TOOL_NAME = 'acme_echo'")
    expect(source).toContain("export const inject = ['tools']")
    expect(source).toContain('ctx.effect(() => ctx.tools.register(defineTool({')
    expect(source).toContain('parameters: {')
    expect(source).toContain('output: {')
    expect(source).toContain('render:')
    expect(source).toContain('async execute(args)')
    expect(text(join(out, 'cordis.patch.yml'))).toContain("id: 'acme_echo'")
    expect(text(join(out, 'cordis.patch.yml'))).toContain("name: '@acme/echo'")

    // The clean shape and the quality scaffolding, as for the command template.
    expectCleanTemplate(out)
    for (const script of ['build', 'test', 'typecheck', 'smoke', 'check:build', 'compat', 'preflight']) {
      expect(manifest.scripts[script], `script ${script}`).toBeTypeOf('string')
    }
    expect(manifest.devDependencies['@deepseek-ai/dsh-tools']).toBe('0.3.0-rc.5')
    expect(manifest.devDependencies['@deepseek-ai/cordis']).toBe('~4.2.1')
    expect(manifest.devDependencies['@deepseek-ai/dsh-commands']).toBeUndefined()
    expect(manifest.engines?.dsh).toBeTypeOf('string')
    expect(text(join(out, 'tsdown.config.ts'))).toContain("'@deepseek-ai/dsh-tools'")

    // Display identity: title and tool name reach both locales and both READMEs.
    const en = JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { title: string, description: string, detail?: string } }
    const zh = JSON.parse(text(join(out, 'locale/zh.json'))) as { meta: { title: string, description: string } }
    expect(en.meta.title).toBe('Echo tool')
    expect(zh.meta.title).toBe('Echo tool')
    expect(en.meta.description).toContain('acme_echo')
    expect(zh.meta.description).toContain('acme_echo')
    expect(en.meta.detail).toBeUndefined()
    for (const file of ['README.md', 'README.zh.md']) {
      const body = text(join(out, file))
      expect(body.split('\n')[0], `${file} title`).toBe('# Echo tool')
      expect(body, `${file} names the tool`).toContain('acme_echo')
      expect(body, `${file} names the package`).toContain('@acme/echo')
    }
    expect(text(join(out, 'test/plugin.test.ts'))).toContain('rejects calls whose arguments break')
  })

  it('derives distinct, valid command and tool names from the package name', () => {
    const commandOf = (dir: string): string => /export const COMMAND_NAME = '([^']+)'/u.exec(text(join(dir, 'src/index.ts')))?.[1] ?? ''
    const toolOf = (dir: string): string => /export const TOOL_NAME = '([^']+)'/u.exec(text(join(dir, 'src/index.ts')))?.[1] ?? ''
    // Each generation spawns the generator, so repeated probes reuse the first result.
    const cache = new Map<string, string>()
    const generated = (template: 'command' | 'tool', name: string): string => {
      const key = `${template}:${name}`
      const hit = cache.get(key)
      if (hit !== undefined) return hit
      const dir = generate(['--name', name, '--template', template])
      const value = template === 'command' ? commandOf(dir) : toolOf(dir)
      cache.set(key, value)
      return value
    }
    const command = (name: string): string => generated('command', name)
    const tool = (name: string): string => generated('tool', name)

    // The scope participates, so two scopes that reduce to the same bare name stay apart.
    expect(command('@a/todo-panel')).toBe('a-todo-panel')
    expect(command('@b/todo-panel')).toBe('b-todo-panel')
    expect(tool('@a/todo-panel')).toBe('a_todo_panel')
    expect(tool('@b/todo-panel')).toBe('b_todo_panel')
    // Punctuation npm allows maps onto the command/tool character sets: `.` becomes `_`
    // in commands (so `todo.panel` and `todo-panel` do not collide there); tool names
    // fold every separator to `_`, so the scope is what keeps two plugins apart.
    expect(command('@b/todo.panel')).toBe('b-todo_panel')
    expect(tool('@b/todo.panel')).toBe('b_todo_panel')
    expect(command('@a/todo.panel')).not.toBe(command('@a/todo-panel'))
    expect(tool('@a/todo.panel')).toBe('a_todo_panel')
    expect(tool('@a/todo-panel')).toBe('a_todo_panel')
    // A name that would start with a digit gets a letter prefix; the reserved PTC
    // program-entry name `run_code` is never claimed as a tool.
    expect(command('2fa-echo')).toBe('cmd-2fa-echo')
    expect(tool('2fa-echo')).toBe('t_2fa_echo')
    expect(tool('@run/code')).toBe('plugin_run_code')
    expect(command('@run/code')).toBe('run-code')
    // Every derived name satisfies the surface it is registered on.
    for (const name of ['@a/todo-panel', '@b/todo.panel', '2fa-echo', '@run/code', '@acme/word-count']) {
      expect(command(name), `${name} command`).toMatch(/^[a-z][a-z0-9_-]*$/u)
      expect(tool(name), `${name} tool`).toMatch(/^[a-z][a-z0-9_]*$/u)
    }
    // The derived name is also the exported plugin name and the composition row id.
    expect(toolOf(generate(['--name', '@acme/word-count', '--template', 'tool']))).toBe('acme_word_count')
    const dir = generate(['--name', '@acme/word-count', '--template', 'command'])
    expect(commandOf(dir)).toBe('acme-word-count')
    expect(text(join(dir, 'cordis.patch.yml'))).toContain("id: 'acme-word-count'")
    expect(text(join(dir, 'src/index.ts'))).toContain('export const name = COMMAND_NAME')
  }, 30_000)

  it('keeps --host-only as the legacy alias for host-only and lets --template win', () => {
    const legacy = generate(['--name', '@acme/legacy', '--host-only'])
    expect(existsSync(join(legacy, 'src/client'))).toBe(false)
    expect(existsSync(join(legacy, 'src/host/remote.ts'))).toBe(true)
    expect(existsSync(join(legacy, 'scripts/templates'))).toBe(false)

    const explicit = generate(['--name', '@acme/explicit', '--template', 'host-only'])
    expect(existsSync(join(explicit, 'src/client'))).toBe(false)
    expect(existsSync(join(explicit, 'src/host/remote.ts'))).toBe(true)

    // `--template` wins over the legacy flag: the clean command shape, not host-only.
    const wins = generate(['--name', '@acme/wins', '--host-only', '--template', 'command'])
    expect(text(join(wins, 'src/index.ts'))).toContain("export const COMMAND_NAME = 'acme-wins'")
    expect(existsSync(join(wins, 'src/host/remote.ts'))).toBe(false)

    // The full template is still the default and never carries the clean-template sources.
    const full = generate(['--name', '@acme/full', '--template', 'full'])
    expect(existsSync(join(full, 'src/client/index.tsx'))).toBe(true)
    expect(existsSync(join(full, 'src/host/install.ts'))).toBe(true)
    expect(existsSync(join(full, 'scripts/templates'))).toBe(false)
  }, 20_000)

  it('refuses an unknown template and screenshots with a clean template', () => {
    const base = mkdtempSync(join(tmpdir(), 'dsh-scaffold-'))
    created.push(base)
    const target = join(base, 'pkg')
    expect(() => execFileSync(
      'node',
      [resolve(root, 'scripts/scaffold.mjs'), target, '--name', '@acme/bad-template', '--template', 'bogus'],
      { cwd: root, stdio: 'pipe' },
    )).toThrow()
    expect(existsSync(target), 'an unknown template must not create the target').toBe(false)
    // A missing `--template` value names every accepted template, `panel` included: a
    // stale hand-written list here is how the fifth template became undiscoverable.
    let missingValue = ''
    try {
      execFileSync(
        'node',
        [resolve(root, 'scripts/scaffold.mjs'), join(base, 'missing-value'), '--name', '@acme/missing-value', '--template'],
        { cwd: root, stdio: 'pipe' },
      )
    } catch (error) {
      missingValue = String((error as { stderr?: Buffer | string }).stderr ?? '')
    }
    expect(missingValue).toContain('--template needs a value (full, host-only, command, tool, panel)')
    expect(existsSync(join(base, 'missing-value'))).toBe(false)
    // Screenshots belong to the full template only.
    expect(() => generate(['--name', '@acme/no-shots', '--template', 'tool', '--screenshots'])).toThrow()
  })

  it('keeps a quoted display title intact in the clean template JSON and READMEs', () => {
    const title = 'A "quoted" \\ title — 测试'
    const out = generate(['--name', '@acme/quoted-title', '--title', title, '--template', 'command'])
    // The title lands in package.json, both locale files and both READMEs: quotes and a
    // backslash must not break the JSON documents or be swallowed by the substitution.
    const manifest = JSON.parse(text(join(out, 'package.json'))) as { description: string }
    expect(manifest.description).toContain(title)
    for (const locale of ['en', 'zh']) {
      const document = JSON.parse(text(join(out, 'locale', `${locale}.json`))) as { meta: { title: string } }
      expect(document.meta.title, locale).toBe(title)
    }
    expect(text(join(out, 'README.md')).split('\n')[0]).toBe(`# ${title}`)
    expect(text(join(out, 'README.zh.md')).split('\n')[0]).toBe(`# ${title}`)
    // A title containing `*/` must not close the JSDoc block the clean template opens
    // with it: the generated source has to stay compilable.
    const commented = generate(['--name', '@acme/comment-title', '--title', 'Close */ comment', '--template', 'tool'])
    const source = text(join(commented, 'src/index.ts'))
    expect(source).toContain('* Close *\\/ comment')
    expect(source).not.toContain('* Close */ comment')
  })

  it('generates the panel template as a clean Host + client plugin', () => {
    const out = generate(['--name', '@acme/notes', '--title', 'Notes panel', '--template', 'panel'])
    const manifest = JSON.parse(text(join(out, 'package.json'))) as {
      name: string
      main: string
      description: string
      exports: Record<string, unknown>
      files: string[]
      scripts: Record<string, string>
      dependencies: Record<string, string>
      devDependencies: Record<string, string>
      peerDependencies: Record<string, string>
      engines?: { dsh?: string }
      dsh: { bundle?: { patch?: string }, client?: { platform?: string, inject?: string[] } }
    }
    const shared = text(join(out, 'src/shared.ts'))
    const hostEntry = text(join(out, 'src/index.ts'))
    const hostRemote = text(join(out, 'src/host/remote.ts'))
    const clientEntry = text(join(out, 'src/client/index.tsx'))
    const clientRemote = text(join(out, 'src/client/remote.ts'))
    const panel = text(join(out, 'src/client/panel.tsx'))
    const css = text(join(out, 'src/client/panel.module.css'))

    // Identity: bundle id = full package name, row id/tab kind = plugin-<slug>, namespace
    // = camelCase of the package-name slug.
    expect(manifest.name).toBe('@acme/notes')
    expect(manifest.main).toBe('lib/index.js')
    expect(manifest.dsh.bundle?.patch).toBe('./cordis.patch.yml')
    expect(manifest.dsh.client?.platform).toBe('web')
    expect(manifest.dsh.client?.inject).toEqual([
      '@deepseek-ai/dsh-client-locale',
      '@deepseek-ai/dsh-client-ui-renderer',
      '@deepseek-ai/dsh-client-ui-sidebar-right',
    ])
    expect(manifest.exports['./client']).toMatchObject({
      types: './lib/types/client/index.d.ts',
      default: './lib/client.js',
    })
    expect(shared).toContain("PACKAGE_NAME = '@acme/notes'")
    expect(shared).toContain("REMOTE_NAMESPACE = 'acmeNotes'")
    expect(shared).toContain("TAB_KIND = 'plugin-acme-notes'")
    expect(text(join(out, 'cordis.patch.yml'))).toContain("id: 'plugin-acme-notes'")
    expect(text(join(out, 'cordis.patch.yml'))).toContain("name: '@acme/notes'")
    expect(text(join(out, 'tsdown.config.ts'))).toContain("const ID = '@acme/notes'")
    expect(text(join(out, 'tsdown.config.ts'))).toContain('dsh-css-modules-inline')
    expect(text(join(out, 'tsdown.config.ts'))).toContain("'@deepseek-ai/dsh-typert-protocol'")
    expect(text(join(out, 'tsdown.config.ts'))).toContain("'@deepseek-ai/schemastery'")

    // Host: Config (greeting) + one unary @Remote method registered as the namespace service.
    expect(hostEntry).toContain('export const Config = z.object')
    expect(hostEntry).toContain("greeting: z.string().default('Hello')")
    expect(hostEntry).toContain('new GreetingService(ctx, config)')
    expect(hostEntry).toContain('export const name = TAB_KIND')
    expect(hostRemote).toContain('export class GreetingService extends TypertRemoteService')
    expect(hostRemote).toContain('super(ctx, REMOTE_NAMESPACE)')
    expect(hostRemote).toMatch(/@Remote\s+async greet\(request: GreetRequest, signal: AbortSignal\)/u)
    // The Host business-error code rides on the Remote namespace, as in the full template.
    expect(hostRemote).toContain("'acmeNotes/bad-request'")

    // Client: inject, 8 dictionaries, the two keyed slot entries, the Remote mount and
    // the panel/codec/CSS pieces.
    expect(clientEntry).toContain("export const inject = ['slots', 'locale']")
    expect(clientEntry).toContain("name: 'sidebar.right.pane.tab'")
    expect(clientEntry).toContain("name: 'sidebar.right.pane.tab.title'")
    expect(clientEntry).toContain('key: TAB_ID')
    expect(clientEntry).toContain("ctx.inject(['remote', 'remote.acmeNotes']")
    // The mounted face is read as an own property, never through the prototype chain.
    expect(clientEntry).toContain("Object.hasOwn(remote, 'acmeNotes')")
    expect(clientEntry).toContain('GREET_CONTRIBUTION')
    expect(clientEntry).toContain('registerSlot(')
    expect(text(join(out, 'src/client/locales.ts'))).toContain("'tab.title': 'Notes panel'")
    expect(text(join(out, 'src/client/locales.ts'))).toContain("'pt'] as const")
    expect(clientRemote).toContain("method: 'greet'")
    expect(clientRemote).toContain('export async function callGreet')
    expect(clientRemote).toContain('mode: \'strict\'')
    expect(panel).toContain('role="status"')
    expect(panel).toContain('role="alert"')
    expect(panel).toContain('aria-live="polite"')
    expect(panel).toContain('aria-busy={loading}')
    expect(css).toContain('@media (max-width: 390px)')
    expect(css).toContain('--dsw-alias-')
    // The idle `role="status"` region must stay in the accessibility tree.
    expect(css).not.toContain('.status:empty')
    expect(text(join(out, 'test/style.test.ts'))).toContain('keeps the live status region rendered')
    // The generated client-entry guards cover duplicate apply, throwing registrations and
    // an inherited prototype member on the Remote face.
    const clientTest = text(join(out, 'test/client.test.ts'))
    for (const guard of ['does not double-register', 'keeps the slot entries when the tab type registration throws', 'does not treat an inherited prototype member']) {
      expect(clientTest, `test/client.test.ts must cover: ${guard}`).toContain(guard)
    }
    expect(clientTest).toContain('Object.create({ [REMOTE_NAMESPACE]: face })')

    // Build/quality scaffolding: scripts wired, platform packages dev-only, React a peer,
    // only the Config schema at runtime; no lockfile, so CI installs are not frozen.
    for (const script of ['build', 'test', 'typecheck', 'smoke', 'check:build', 'compat', 'preflight']) {
      expect(manifest.scripts[script], `script ${script}`).toBeTypeOf('string')
    }
    expect(manifest.scripts.smoke).toBe('node scripts/smoke-client.mjs && node scripts/smoke-host.mjs')
    expect(manifest.scripts.scaffold).toBeUndefined()
    expect(manifest.dependencies).toEqual({ '@deepseek-ai/schemastery': '^3.19.0' })
    expect(manifest.devDependencies['@deepseek-ai/dsh-typert-protocol']).toBe('0.3.0-rc.5')
    expect(manifest.devDependencies['@deepseek-ai/dsh-client-ui-sidebar-right']).toBe('0.3.0-rc.5')
    expect(manifest.devDependencies['@deepseek-ai/cordis']).toBe('~4.2.1')
    expect(manifest.peerDependencies.react).toBeTypeOf('string')
    expect(manifest.engines?.dsh).toBeTypeOf('string')
    expect(text(join(out, 'vitest.config.ts'))).toContain("environment: 'jsdom'")
    expect(text(join(out, 'vitest.config.ts'))).toContain("name: 'node'")
    expect(text(join(out, '.github/workflows/ci.yml'))).toContain('--no-frozen-lockfile')
    expect(text(join(out, '.github/workflows/publish.yml'))).toContain('--no-frozen-lockfile')
    expect(text(join(out, '.github/workflows/compat.yml'))).toContain('--no-frozen-lockfile')

    // Clean: no starter demo/install/generator, no placeholder left, README trees real.
    expectCleanPanelTemplate(out)

    // Display identity: title and description reach the metadata and both READMEs.
    const en = JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { title: string, description: string, detail?: string } }
    const zh = JSON.parse(text(join(out, 'locale/zh.json'))) as { meta: { title: string, description: string, detail?: string } }
    expect(en.meta.title).toBe('Notes panel')
    expect(zh.meta.title).toBe('Notes panel')
    expect(en.meta.description).toContain('greet')
    expect(zh.meta.description).toContain('greet')
    expect(en.meta.detail).toBeUndefined()
    for (const file of ['README.md', 'README.zh.md']) {
      const body = text(join(out, file))
      expect(body.split('\n')[0], `${file} title`).toBe('# Notes panel')
      expect(body, `${file} names the package`).toContain('@acme/notes')
      expect(body, `${file} names the slug`).toContain('plugin-acme-notes')
      expect(body, `${file} names the namespace`).toContain('acmeNotes')
      expect(body, `${file} names the Host method`).toContain('greet')
    }
  })

  it('derives the plugin- tab kind, prototype-safe namespace and bundle id from the package name', () => {
    const panelOf = (name: string): { kind: string, namespace: string, packageName: string } => {
      const dir = generate(['--name', name, '--template', 'panel'])
      const shared = text(join(dir, 'src/shared.ts'))
      const pick = (key: string): string => new RegExp(`${key} = '([^']+)'`, 'u').exec(shared)?.[1] ?? ''
      expect(text(join(dir, 'tsdown.config.ts')), `${name} bundle id`).toContain(`const ID = '${name}'`)
      return { kind: pick('TAB_KIND'), namespace: pick('REMOTE_NAMESPACE'), packageName: pick('PACKAGE_NAME') }
    }

    // The scope is folded into the slug, the tab kind/row id is `plugin-<slug>` (never a
    // bare shipped kind), the namespace is camelCase of the package-name slug, and the
    // bundle id stays the full package name so the client module table keys it correctly.
    expect(panelOf('@acme/notes')).toEqual({ kind: 'plugin-acme-notes', namespace: 'acmeNotes', packageName: '@acme/notes' })
    expect(panelOf('@a/todo-panel')).toEqual({ kind: 'plugin-a-todo-panel', namespace: 'aTodoPanel', packageName: '@a/todo-panel' })
    // `.` has no place in a command-safe slug, so it becomes `_`; the camelCase namespace
    // folds it like any other separator.
    expect(panelOf('@a/todo.panel')).toEqual({ kind: 'plugin-a-todo_panel', namespace: 'aTodoPanel', packageName: '@a/todo.panel' })
    expect(panelOf('@a/todo-panel').kind).not.toBe(panelOf('@a/todo.panel').kind)
    // A digit-leading name gets `cmd-` from the slug rule and then the `plugin-` prefix;
    // the namespace gets its `p` prefix.
    expect(panelOf('2fa-notes')).toEqual({ kind: 'plugin-cmd-2fa-notes', namespace: 'p2faNotes', packageName: '2fa-notes' })
    // Prototype-safe namespaces: `constructor` and `prototype` must never become the
    // namespace, or `remote.<namespace>` could resolve an inherited member.
    expect(panelOf('constructor')).toEqual({ kind: 'plugin-constructor', namespace: 'pconstructor', packageName: 'constructor' })
    expect(panelOf('prototype')).toEqual({ kind: 'plugin-prototype', namespace: 'pprototype', packageName: 'prototype' })
    // Every derived value satisfies the surface it is used on; the namespace is neither a
    // prototype member nor `prototype`, and the kind is always plugin-prefixed.
    for (const name of [
      '@acme/notes', '@a/todo-panel', '@a/todo.panel', '2fa-notes', '@run/code',
      'guide', 'constructor', 'prototype', 'tostring', 'valueof', 'hasownproperty',
    ]) {
      const { kind, namespace, packageName } = panelOf(name)
      expect(kind, `${name} kind`).toMatch(/^plugin-[a-z][a-z0-9_-]*$/u)
      expect(kind, `${name} kind`).not.toBe('guide')
      expect(namespace, `${name} namespace`).toMatch(/^[a-z][A-Za-z0-9]*$/u)
      expect(Object.hasOwn(Object.prototype, namespace), `${name} namespace must not be an Object.prototype member`).toBe(false)
      expect(namespace, `${name} namespace`).not.toBe('prototype')
      expect(packageName, `${name} package name`).toBe(name)
    }
    // The derived values land in the patch, the client's namespace injection and the
    // exported plugin name together — the three places the runtime reads.
    const dir = generate(['--name', '@acme/notes', '--template', 'panel'])
    expect(text(join(dir, 'cordis.patch.yml'))).toContain("id: 'plugin-acme-notes'")
    expect(text(join(dir, 'src/client/index.tsx'))).toContain("'remote.acmeNotes'")
    expect(text(join(dir, 'src/index.ts'))).toContain('export const name = TAB_KIND')
  }, 30_000)

  it('prefixes the panel tab kind so a package named guide cannot take over the shipped page', () => {
    const out = generate(['--name', 'guide', '--template', 'panel'])
    const shared = text(join(out, 'src/shared.ts'))
    const patch = text(join(out, 'cordis.patch.yml'))

    // The package keeps its name and its camelCase namespace; only what the sidebar and
    // the composition row key on — kind, row id and exported name — gets the prefix.
    expect(shared).toContain("TAB_KIND = 'plugin-guide'")
    expect(shared).toContain("REMOTE_NAMESPACE = 'guide'")
    expect(patch).toContain("id: 'plugin-guide'")
    expect(patch).toContain("name: 'guide'")
    // Never a bare `id: guide` row or a bare `guide` tab kind: those belong to the
    // shipped guide page.
    expect(patch).not.toMatch(/id:\s*['"]?guide['"]?\s*$/mu)
    expect(shared).not.toContain("TAB_KIND = 'guide'")
    expect(text(join(out, 'src/client/index.tsx'))).toContain('kind: TAB_KIND')
    expect(text(join(out, 'src/index.ts'))).toContain('export const name = TAB_KIND')
    expect(text(join(out, 'src/host/remote.ts'))).toContain("'guide/bad-request'")
    expect(text(join(out, 'README.md'))).toContain('plugin-guide')
    expect(text(join(out, 'scripts/smoke-client.mjs'))).toContain("tabType.kind !== 'plugin-guide'")
  })

  it('keeps the panel Remote namespace prototype-safe for a package named constructor', () => {
    const out = generate(['--name', 'constructor', '--template', 'panel'])
    const shared = text(join(out, 'src/shared.ts'))
    expect(shared).toContain("REMOTE_NAMESPACE = 'pconstructor'")
    expect(shared).toContain("TAB_KIND = 'plugin-constructor'")
    expect(text(join(out, 'cordis.patch.yml'))).toContain("id: 'plugin-constructor'")

    const client = text(join(out, 'src/client/index.tsx'))
    // The injected service and the own-property guard both use the safe namespace; no
    // `remote.constructor` read exists to resolve `Object` from the prototype chain.
    expect(client).toContain("ctx.inject(['remote', 'remote.pconstructor']")
    expect(client).toContain("Object.hasOwn(remote, 'pconstructor')")
    expect(client).not.toContain("'remote.constructor'")
    expect(client).not.toContain('remote.constructor')
    // The generated Host error code and client test follow the namespace; the generated
    // identity guard rejects prototype-colliding namespaces.
    expect(text(join(out, 'src/host/remote.ts'))).toContain("'pconstructor/bad-request'")
    expect(text(join(out, 'test/client.test.ts'))).toContain('inheritedFace')
    expect(text(join(out, 'test/identity.test.ts'))).toContain('Object.hasOwn(Object.prototype, REMOTE_NAMESPACE)')
  })

  it('keeps a quoted display title intact in the panel template source, JSON and READMEs', () => {
    const title = `Ada's "notes" */ $& $1`
    const out = generate(['--name', '@acme/quoted-notes', '--title', title, '--template', 'panel'])
    // The title lands in JSON documents, in single-quoted TS string literals (the
    // dictionaries) and in JSDoc: JSON needs escaping, the literal needs its quote
    // escaped, and the JSDoc must not close its comment early. `$&`/`$1` must stay
    // literal in every one of them (they are String.replace patterns otherwise).
    expect((JSON.parse(text(join(out, 'package.json'))) as { description: string }).description).toContain(title)
    expect((JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { title: string } }).meta.title).toBe(title)
    expect((JSON.parse(text(join(out, 'locale/zh.json'))) as { meta: { title: string } }).meta.title).toBe(title)
    expect(text(join(out, 'README.md')).split('\n')[0]).toBe(`# ${title}`)
    expect(text(join(out, 'README.zh.md')).split('\n')[0]).toBe(`# ${title}`)
    expect(text(join(out, 'src/client/locales.ts'))).toContain(`'tab.title': 'Ada\\'s "notes" */ $& $1'`)
    expect(text(join(out, 'src/index.ts'))).toContain(`Ada's "notes" *\\/ $& $1 — Host entry.`)
    // The generated dictionary still parses as TypeScript: the literal is complete and
    // no `$&`/`$1` substitution mangled the surrounding syntax.
    expect(tsDiagnostics(join(out, 'src/client/locales.ts'))).toEqual([])
  })

  it('keeps a dollar-sign display title intact in the full template dictionaries and READMEs', () => {
    const title = 'A $& B $1 C'
    const out = generate(['--name', '@acme/dollar-title', '--title', title])
    const dictionary = text(join(out, 'src/client/locales.ts'))
    const readme = text(join(out, 'README.md'))

    // `rewriteDisplayIdentity` writes the title into the dictionaries and the README
    // prose: `$&` and `$1` must be literal text there, not String.replace patterns that
    // splice the matched token (or a captured group) back in.
    expect(readme).toContain(`**${title}**`)
    expect(readme).not.toContain('Plugin Starter')
    expect(readme).not.toContain('A Plugin Starter')
    expect((JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { title: string } }).meta.title).toBe(title)
    for (const key of ['tab.title', 'guide.title', 'panel.heading', 'command.label']) {
      const values = [...dictionary.matchAll(new RegExp(`'${key.replace(/\./gu, '\\.')}': '([^']*)'`, 'gu'))].map((match) => match[1])
      expect(values.length, `${key} must appear in all eight locales`).toBe(8)
      expect(new Set(values), `${key} must carry the literal title`).toEqual(new Set([title]))
    }
    // The corrupted literal would be a syntax error (or a truncated string): the
    // generated dictionary must parse cleanly with the full title inside.
    expect(tsDiagnostics(join(out, 'src/client/locales.ts'))).toEqual([])
  })

  it('refuses a target directory that is not empty', () => {
    const out = generate(['--name', '@acme/occupied'])
    expect(() => execFileSync(
      'node',
      [resolve(root, 'scripts/scaffold.mjs'), out, '--name', '@acme/occupied-again'],
      { cwd: root, stdio: 'pipe' },
    )).toThrow()
  })

  it('refuses a display title over 120 characters or with line breaks', () => {
    for (const title of ['x'.repeat(121), 'Two\nLines', 'Trailing newline\n', 'LS\u2028here', 'Tab\there']) {
      expect(
        () => generate(['--name', '@acme/bad-title', '--title', title]),
        JSON.stringify(title),
      ).toThrow()
    }
    // The limit is inclusive and applies to the trimmed title.
    const limit = 'T'.repeat(120)
    const out = generate(['--name', '@acme/title-limit', '--title', limit])
    expect((JSON.parse(text(join(out, 'locale/en.json'))) as { meta: { title: string } }).meta.title).toBe(limit)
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
