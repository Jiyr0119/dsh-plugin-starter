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
