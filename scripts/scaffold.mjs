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
 *   bundle id, `PACKAGE_NAME`, the composition row, the locale namespace, the tab
 *   kind, and the display identity (Plugin Manager title, tab/guide/command labels in
 *   all eight locales, README entry name). `test/assembly.test.ts` and
 *   `test/scaffold.test.ts` fail if one drifts;
 * - the generated package speaks for itself: the template's screenshots, its
 *   "start a new plugin from this one" section and its hardcoded case counts are gone
 *   (`--screenshots` opts back into the images);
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
const TEXT_EXTENSIONS = ['.md', '.json', '.ts', '.tsx', '.yml', '.yaml', '.mjs', '.js', '.html']

/** Deleted outright in the host-only shape. */
const HOST_ONLY_REMOVE = [
  'src/client',
  'test/dom',
  'test/locales.test.ts',
  'test/platform-contract.test.ts',
  // Drives the browser entry, which this shape does not have.
  'test/guards.test.ts',
  // Exercises the browser bundle's slot registrations; no browser half, no slots.
  'test/client-slots.test.ts',
  'scripts/smoke-client.mjs',
  // The detail document and its preview illustrate the browser panel this shape
  // does not have; `makeHostOnly` removes the `meta.detail` declaration with them.
  'docs/DETAIL.md',
  'docs/DETAIL.zh.md',
  'docs/preview.svg',
]

/**
 * README replacements for the host-only shape. The template's README describes a browser
 * half — a tab, a panel, screenshots, a `lib/client.js` smoke check, a detail document —
 * that this shape deliberately does not ship. Each entry removes or rewrites one of
 * those claims, so the generated README does not point at deleted files.
 */
const HOST_ONLY_README_RULES = {
  'README.md': [
    [/^- \*\*Both halves wired for real work\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **Host only** — one Host entry with `Config` (live-editable, persisted) and a Typert Remote service; no browser half, no client bundle.'],
    [/^- \*\*The build chain that is hard to rediscover\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **The Host build chain** — tsdown ESM bundle, standard-decorator lowering for the Host half, platform packages kept external, and a `check:build` step that proves the exports resolve.'],
    [/^- \*\*Tests that catch the classic mistakes\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **Tests that catch the classic mistakes** — name consistency across manifest and patch, request validation, the Host service executed end to end, and `Config` getters read at call time.'],
    [/^- \*\*Installable, not just buildable\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **Installable, not just buildable** — `locale/{en,zh}.json` display metadata (`meta.title` / `meta.description`) and a family-style `icon.svg` export, so Plugin Manager shows a real title, description and icon instead of the package name and default artwork.'],
    [/^- \*\*A contract check the platform does not do for you\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
    [/^- \*\*A new plugin from the panel, without leaving DSH\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
    [/^- \*\*A post-build smoke check\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **A post-build smoke check** — imports `lib/index.js`, asserts the Host module shape, and calls `apply()` against a stub Cordis context.'],
    [/\nThen open the right sidebar[^\n]*\n/u, '\nThere is no tab or `/starter` command in this shape; the `--dump-config` step above is the install check.\n'],
    [/### Try the scaffold in DSH\n/u, '### Try the plugin in DSH\n'],
    [/^pnpm test        # [^\n]*$/mu, 'pnpm test        # unit cases: request, config, host service, assembly, display metadata'],
    [/^pnpm build       # lib\/index\.js \+ lib\/client\.js \+ lib\/types$/mu, 'pnpm build       # lib/index.js + lib/types'],
    [/^pnpm smoke       # [^\n]*$/mu, 'pnpm smoke       # imports lib/index.js and runs apply() on a Cordis context'],
    [/^# 2\) real profile: the tab appears under the right-sidebar guide page$/mu, '# 2) real profile: the Host row mounts (no tab in this shape)'],
    [/^\| `src\/client\/index\.tsx` \|[^\n]*\n/mu, ''],
    [/^\| `src\/client\/locales\.ts` \|[^\n]*\n/mu, ''],
    [/^\| `locale\/en\.json`, `locale\/zh\.json` \| `meta\.title` \/ `meta\.description` \/ `meta\.detail`[^\n]*\n/mu,
      '| `locale/en.json`, `locale/zh.json` | `meta.title` / `meta.description` — the rows Plugin Manager shows without activating |\n'],
  ],
  'README.zh.md': [
    [/^- \*\*两半都接好[\s\S]*?(?=\n- |\n\n)/mu,
      '- **只有 Host 半区** — 一个带 `Config`（可热改、持久化）的 Host 入口和一个 Typert Remote 服务；没有浏览器端，也没有 client bundle。'],
    [/^- \*\*难以重新摸索的构建链\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **Host 构建链** — tsdown ESM 产物、Host 半区的标准装饰器降级、平台包保持外置，再加一步 `check:build` 证明 exports 真能解析。'],
    [/^- \*\*能抓住经典错误的测试\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **能抓住经典错误的测试** — 清单与补丁的包名一致、请求校验、Host 服务的端到端执行，以及 `Config` getter 在调用时读取。'],
    [/^- \*\*能装,不只是能编译\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **能装，不只是能编译** — `locale/{en,zh}.json` 的展示元数据（`meta.title` / `meta.description`）和家族规范的 `icon.svg` 导出；插件管理里看到的是真实标题、描述和图标，而不是包名与默认占位图。'],
    [/^- \*\*平台不替你做的契约检查\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
    [/^- \*\*不离开 DSH 就能生成下一个插件\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
    [/^- \*\*构建后冒烟检查\*\*[\s\S]*?(?=\n- |\n\n)/mu,
      '- **构建后冒烟检查** — 导入 `lib/index.js`，断言 Host 模块形状，并用桩 Cordis 上下文调用 `apply()`。'],
    [/\n然后打开右侧栏[^\n]*\n/u, '\n这个形态没有标签页，也没有 `/starter` 命令；上面第 1 步的 `--dump-config` 就是安装检查。\n'],
    [/### 在 DSH 里试用这个脚手架\n/u, '### 在 DSH 里试用\n'],
    [/^pnpm test        # [^\n]*$/mu, 'pnpm test        # 单元用例:请求校验、Config、Host 服务、装配一致性、展示元数据'],
    [/^pnpm build       # lib\/index\.js \+ lib\/client\.js \+ lib\/types$/mu, 'pnpm build       # lib/index.js + lib/types'],
    [/^pnpm smoke       # [^\n]*$/mu, 'pnpm smoke       # 导入 lib/index.js,在 Cordis 上下文里调用 apply()'],
    [/^# 2\) 真实 profile:右侧栏引导页出现标签页$/mu, '# 2) 真实 profile:Host 那一行挂载成功(此形态没有标签页)'],
    [/^\| `src\/client\/index\.tsx` \|[^\n]*\n/mu, ''],
    [/^\| `src\/client\/locales\.ts` \|[^\n]*\n/mu, ''],
    [/^\| `locale\/en\.json`、`locale\/zh\.json` \| `meta\.title` \/ `meta\.description` \/ `meta\.detail`[^\n]*\n/mu,
      '| `locale/en.json`、`locale/zh.json` | `meta.title` / `meta.description` —— 插件管理不激活就要读的展示元数据 |\n'],
  ],
}

/**
 * Dictionary keys whose value is the plugin's own name. They are rewritten in every
 * locale: a generated package is called what you named it, not "Plugin starter".
 */
const DISPLAY_TITLE_KEYS = ['tab.title', 'guide.title', 'panel.heading', 'command.label']

/**
 * Dictionary keys whose value is a sentence. The template's own title is replaced
 * inside them, leaving the sentence intact.
 */
const DISPLAY_PROSE_KEYS = ['guide.description', 'command.description']

/**
 * Where a generated README still describes the template itself. One entry per file, so
 * a file can lose several sections without a later key overwriting an earlier one.
 */
const STARTER_SECTIONS = [
  { file: 'README.md', pattern: /## Start a new plugin from this one\n[\s\S]*?(?=\n## |\n*$)/u },
  { file: 'README.zh.md', pattern: /## 从本模板生成新插件\n[\s\S]*?(?=\n## |\n*$)/u },
  // The template's own identity: badges and the author's plugin-family links must not
  // travel into a generated package.
  { file: 'README.md', pattern: /\n?<!-- badges:start -->[\s\S]*?<!-- badges:end -->\n?/u },
  { file: 'README.zh.md', pattern: /\n?<!-- badges:start -->[\s\S]*?<!-- badges:end -->\n?/u },
  { file: 'README.md', pattern: /\n?<!-- family:start -->[\s\S]*?<!-- family:end -->\n?/u },
  { file: 'README.zh.md', pattern: /\n?<!-- family:start -->[\s\S]*?<!-- family:end -->\n?/u },
  // The comparison table and its badges describe the template, not the generated package.
  { file: 'README.md', pattern: /## Why not the official template\?\n[\s\S]*?(?=\n## |\n\*\*What you get\*\*|\n*$)/u },
  { file: 'README.zh.md', pattern: /## 为什么不直接用官方模板\?\n[\s\S]*?(?=\n## |\n\*\*你能拿到什么\*\*|\n*$)/u },
]

/** File-tree lines that describe the starter's own generator. */
const STARTER_TREE_LINES = [
  /^scripts\/scaffold\.mjs.*\n/mu,
]

/** File-tree lines for the template's screenshots; gone when the images are. */
const SCREENSHOT_TREE_LINES = [
  /^docs\/images\/.*\n/mu,
]

/** The template title tokens, replaced in generated prose (README, locale metadata). */
const TITLE_TOKEN = /[\x20-\x7E]/u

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
  const options = { verify: false, hostOnly: false, screenshots: false }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--verify') { options.verify = true; continue }
    if (token === '--host-only') { options.hostOnly = true; continue }
    if (token === '--screenshots') { options.screenshots = true; continue }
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

/** Longest display title the generator accepts; mirrors TITLE_MAX in src/shared.ts. */
const TITLE_MAX = 120

/** Line breaks (including U+2028/U+2029) and other control characters a title must not contain. */
const TITLE_CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u

/**
 * Refuse a title that would corrupt JSON metadata, a locale label or a README line.
 * The Host bridge validates first; this is the same rule for direct CLI use.
 */
function assertValidTitle(title) {
  if (TITLE_CONTROL.test(title)) throw new Error('display title must not contain line breaks or control characters')
  if (title.length > TITLE_MAX) throw new Error(`display title is too long (${title.length} > ${TITLE_MAX} characters)`)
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
const STARTER_ONLY_FILES = ['scripts/scaffold.mjs', 'test/scaffold.test.ts', 'screenshots.json']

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

/** Escape a string for literal use inside a `RegExp`. */
function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/** Escape a string for a single-quoted TypeScript literal. */
function escapeLiteral(value) {
  return value.replace(/\\/gu, '\\\\').replace(/'/gu, "\\'")
}

/**
 * Read the display identity this starter ships, so the sweep below derives it from the
 * source instead of hardcoding eight translations that would drift.
 *
 * @param dir - the repository being copied.
 * @returns the template's title tokens and its prose dictionary entries.
 */
async function readSourceDisplay(dir) {
  const titles = new Set()
  const prose = new Map()
  for (const locale of ['en', 'zh']) {
    try {
      const json = JSON.parse(await readFile(join(dir, 'locale', `${locale}.json`), 'utf8'))
      if (typeof json?.meta?.title === 'string') titles.add(json.meta.title)
    } catch {
      // A missing locale file is one fewer token to sweep, not an error.
    }
  }
  try {
    const source = await readFile(join(dir, 'src/client/locales.ts'), 'utf8')
    for (const key of DISPLAY_TITLE_KEYS) {
      const pattern = new RegExp(`'${escapeRe(key)}':\\s*'([^'\\\\]*)'`, 'gu')
      for (const match of source.matchAll(pattern)) titles.add(match[1])
    }
    for (const key of DISPLAY_PROSE_KEYS) {
      const pattern = new RegExp(`'${escapeRe(key)}':\\s*'([^'\\\\]*)'`, 'gu')
      const values = [...source.matchAll(pattern)].map((match) => match[1])
      if (values.length > 0) prose.set(key, values)
    }
  } catch {
    // No client dictionaries (a host-only source): the locale metadata is all there is.
  }
  return { titles: [...titles].filter((title) => title.length > 1), prose }
}

/** Replace template title tokens with the new display title (ASCII tokens ignore case). */
function replaceTitleTokens(text, tokens, title) {
  let out = text
  for (const token of tokens) {
    if (token === title) continue
    if (!TITLE_TOKEN.test(token)) {
      out = out.split(token).join(title)
      continue
    }
    // `/starter` is a command name and `remote.starter` a service key: the display
    // title must not swallow them, so a preceding `/`, `.` or `@` blocks the match.
    // A trailing `-` matters too: `starter-only` is a role, not the plugin's name.
    out = out.replace(new RegExp(`(?<![/@.\\w-])${escapeRe(token)}(?![-\\w])`, 'giu'), title)
  }
  return out
}

/**
 * Rewrite the display identity: Plugin Manager metadata, the tab/guide/command labels in
 * all eight locales, and the template's own name inside generated prose.
 *
 * @param dir - the generated package.
 * @param options - `title` is the human title the caller asked for, `command` the
 *   generated slash command, `hostOnly` the shape the package was generated in.
 * @returns the files that actually changed.
 */
async function rewriteDisplayIdentity(dir, { title, command, hostOnly }) {
  const changed = []
  const { titles: tokens, prose } = await readSourceDisplay(ROOT)

  const dictionary = resolve(dir, 'src/client/locales.ts')
  if (existsSync(dictionary)) {
    let text = await readFile(dictionary, 'utf8')
    for (const key of DISPLAY_TITLE_KEYS) {
      const pattern = new RegExp(`('${escapeRe(key)}':\\s*)'(?:[^'\\\\]|\\\\.)*'`, 'gu')
      text = text.replace(pattern, `$1'${escapeLiteral(title)}'`)
    }
    for (const values of prose.values()) {
      for (const value of values) {
        const next = replaceTitleTokens(value, tokens, title)
        if (next !== value) text = text.split(`'${value}'`).join(`'${escapeLiteral(next)}'`)
      }
    }
    await writeFile(dictionary, text)
    changed.push('src/client/locales.ts')
  }

  for (const locale of ['en', 'zh']) {
    const file = resolve(dir, 'locale', `${locale}.json`)
    if (!existsSync(file)) continue
    await editJson(file, (json) => {
      if (typeof json?.meta?.title === 'string') json.meta.title = title
      if (typeof json?.meta?.description === 'string') json.meta.description = generatedDescription({ locale, title, command, hostOnly })
    })
    changed.push(`locale/${locale}.json`)
  }

  for (const file of ['README.md', 'README.zh.md']) {
    const path = resolve(dir, file)
    if (!existsSync(path)) continue
    const text = await readFile(path, 'utf8')
    const next = replaceTitleTokens(text, tokens.filter((token) => token.length > 2), title)
    if (next !== text) {
      await writeFile(path, next)
      changed.push(file)
    }
  }
  return changed
}

/**
 * The Plugin Manager description a generated package should carry.
 *
 * The template's own copy is true of this repository and of no generated copy: it
 * promises five steps, a generator and (for the host-only shape) a browser half. The
 * per-shape sentences below are derived from the shape, not the template.
 *
 * @param options - locale, display title, generated command and shape.
 * @returns the description written into that locale's `meta.description`.
 */
function generatedDescription({ locale, title, command, hostOnly }) {
  if (hostOnly) {
    return locale === 'zh'
      ? `一个仅 Host 的 DSH 插件：一个带可热改 Config 的 Host 入口和 Typert Remote 方法，自带单元测试与冒烟检查；这个形态不贡献任何界面。`
      : `A Host-only DSH plugin: one Host entry with a live-editable Config and Typert Remote methods, covered by unit tests and a smoke check. It contributes no UI.`
  }
  return locale === 'zh'
    ? `在右侧栏加入「${title}」标签页，并提供 /${command} 命令。面板分四步：一元 Host 快照、可取消的流、读已装插件的契约自检、下一步入口。默认不联网、不写文件。`
    : `Adds a ${title} tab to the right sidebar and a /${command} command. Four steps: a unary Host snapshot, a cancellable stream, a contract check of installed plugins, and the next steps. It stays offline.`
}

/** Delete the template's screenshots and every reference to them. */
async function stripScreenshots(dir) {
  await rm(resolve(dir, 'docs/images'), { recursive: true, force: true })
  const rules = {
    'README.md': [
      [/## Screenshots\n[\s\S]*?(?=\*\*What you get\*\*)/u, ''],
      [/\n\(\[what that looks like\]\(#screenshots\)\)\./u, '.'],
    ],
    'README.zh.md': [
      [/## 截图\n[\s\S]*?(?=\*\*你能拿到什么\*\*)/u, ''],
      [/\(\[截图\]\(#截图\)\)/u, ''],
    ],
  }
  for (const [file, replacements] of Object.entries(rules)) {
    const path = resolve(dir, file)
    if (!existsSync(path)) continue
    let text = await readFile(path, 'utf8')
    for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement)
    await writeFile(path, text)
  }
}

/** Count the cases a generated package still carries; the scaffold's own are dropped. */
async function countCases(dir) {
  let total = 0
  for (const file of await listFiles(dir)) {
    if (!/\.test\.[cm]?tsx?$/u.test(file)) continue
    const body = await readFile(file, 'utf8')
    total += [...body.matchAll(/(?:^|\n)[ \t]*(?:it|test)(?:\.(?:each|skip|todo|fails|concurrent))?\(/gu)].length
  }
  return total
}

/**
 * Trim the generated README: the starter's own generator section, its file-tree line,
 * and every hardcoded case count (the generated package carries fewer than the starter).
 *
 * @param dir - the generated package.
 * @param options - `screenshots` keeps the screenshot tree line when images were kept.
 */
async function trimGeneratedReadme(dir, { screenshots }) {
  const cases = await countCases(dir)
  for (const { file, pattern } of STARTER_SECTIONS) {
    const path = resolve(dir, file)
    if (!existsSync(path)) continue
    let text = await readFile(path, 'utf8')
    text = text.replace(pattern, '')
    for (const line of STARTER_TREE_LINES) text = text.replace(line, '')
    if (!screenshots) for (const line of SCREENSHOT_TREE_LINES) text = text.replace(line, '')
    text = text.replace(/(^test\/\s+)\d+(?= unit \+ DOM \+ contract cases)/mu, `$1${cases}`)
    text = text.replace(/(# )\d+(?= cases: locales)/u, `$1${cases}`)
    text = text.replace(/(^test\/\s+)\d+(?= 个单元 \+ DOM \+ 契约用例)/mu, `$1${cases}`)
    text = text.replace(/(# )\d+(?= 个用例:语言)/u, `$1${cases}`)
    // Table rows that describe a file this shape did not copy (the demo tests a
    // host-only package does not have, the scaffold's own guard test) would be lies.
    text = text.split('\n').filter((line) => {
      const row = /^\| `((?:test|scripts|docs)\/[^`]+)`/u.exec(line)
      return row === null || existsSync(resolve(dir, row[1]))
    }).join('\n')
    // Dropping a row changes how many files describe the demo; the sentence above the
    // table has to say the new number, or the generated README contradicts itself.
    const WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
    const NUMERAL = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十']
    const demoRows = [...text.matchAll(/^\| `test\/[^`]+` \| demo \|/gmu)].length
    const demoRowsZh = [...text.matchAll(/^\| `test\/[^`]+` \| 示例 \|/gmu)].length
    text = text.replace(/(\b)(?:one|two|three|four|five|six|seven|eight|nine|ten)( files describe the demo)/u,
      `$1${WORD[demoRows] ?? String(demoRows)}$2`)
    text = text.replace(/([零一两三四五六七八九十])个文件描述的是示例/u,
      `${NUMERAL[demoRowsZh] ?? String(demoRowsZh)}个文件描述的是示例`)
    await writeFile(path, text)
  }
}

/**
 * The template's README describes the panel as five steps with a generator. A generated
 * package loses the generator (`STARTER_ONLY_FILES`), so step 05 disappears with it and
 * any sentence that promises it would be false. The host-only shape has a larger,
 * separate rewrite in `makeHostOnly`.
 *
 * @param dir - the generated package.
 */
async function trimGeneratedClaims(dir) {
  const rules = {
    'README.md': [
      // The generator capability belongs to the template, not to a generated package.
      [/^- \*\*A new plugin from the panel, without leaving DSH\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
      [/in five numbered steps:/u, 'in four numbered steps:'],
      [/ and step 05 generates a brand-new plugin without leaving DSH:/u, ':'],
    ],
    'README.zh.md': [
      [/^- \*\*不离开 DSH 就能生成下一个插件\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
      [/五步按顺序排好/u, '四步按顺序排好'],
      [/第 05 步不离开 DSH 就能生成一个新插件:/u, ''],
    ],
  }
  for (const [file, replacements] of Object.entries(rules)) {
    const path = resolve(dir, file)
    if (!existsSync(path)) continue
    let text = await readFile(path, 'utf8')
    for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement)
    await writeFile(path, text)
  }
}

/**
 * The package name without `@`, with the scope folded in: `@acme/todo-panel` →
 * `acme-todo-panel`, `todo-panel` → `todo-panel`.
 *
 * The scope has to participate: `@a/todo-panel` and `@b/todo.panel` both reduce to
 * `todo-panel`/`todo.panel`, and two plugins that share a Remote namespace or a slash
 * command collide at runtime.
 */
function qualifiedName(name) {
  return name.replace(/^@/u, '').replace(/\//u, '-').toLowerCase()
}

/**
 * A camelCase identifier from a package name: `@acme/todo-panel` → `acmeTodoPanel`.
 * The Remote namespace has to be a plain identifier, because the client reaches it as
 * `ctx.remote.<namespace>`.
 */
function identifierName(name) {
  const words = qualifiedName(name).split(/[^A-Za-z0-9]+/u).filter((word) => word.length > 0)
  const joined = words
    .map((word, index) => (index === 0
      ? word.toLowerCase()
      : `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`))
    .join('')
  return /^[A-Za-z]/u.test(joined) ? joined : `p${joined}`
}

/** Read the source namespace and command name from `src/shared.ts`. */
async function readSourceNamespace(dir) {
  const shared = await readFile(join(dir, 'src/shared.ts'), 'utf8')
  return {
    namespace: /STARTER_NAMESPACE = '([^']+)'/u.exec(shared)?.[1],
    command: /COMMAND_NAME = '([^']+)'/u.exec(shared)?.[1],
  }
}

/**
 * Rewrite the service identity a generated package must not share with the template:
 * the Cordis service key / Typert Remote namespace (`remote.starter` → `remote.todoPanel`),
 * the business error code that rides on it, and the slash command (`/starter` →
 * `/todo-panel`), which the platform requires to be unique across contributions.
 *
 * Both constants live in `src/shared.ts`; everything else derives from them, so this
 * pass only has to move a handful of literal spellings.
 *
 * @returns the files that changed.
 */
async function rewriteNamespace(dir, { from, to, command }) {
  if (from === undefined || from === '') return []
  const rules = [
    [new RegExp(`(STARTER_NAMESPACE = ')${escapeRe(from)}(')`, 'u'), `$1${to}$2`],
    [new RegExp(`(COMMAND_NAME = ')${escapeRe(from)}(')`, 'u'), `$1${command}$2`],
    // Property access and the composed service key (`remote.starter`).
    [new RegExp(`remote\\?\\.${escapeRe(from)}`, 'gu'), `remote?.${to}`],
    [new RegExp(`remote\\.${escapeRe(from)}`, 'gu'), `remote.${to}`],
    [new RegExp(`readonly ${escapeRe(from)}\\?:`, 'gu'), `readonly ${to}?:`],
    // The stub namespace object in the client smoke check.
    [new RegExp(`^([ \\t]*)${escapeRe(from)}: \\{$`, 'gmu'), `$1${to}: {`],
    // The business error code the Host throws and the client explains.
    [new RegExp(`'${escapeRe(from)}/`, 'gu'), `'${to}/`],
    // User-facing command mentions in README, messages and comments.
    [new RegExp(`/${escapeRe(from)}\\b`, 'gu'), `/${command}`],
    // Backticked namespace mentions in doc comments.
    [new RegExp(`\`${escapeRe(from)}\``, 'gu'), `\`${to}\``],
  ]
  const changed = []
  for (const file of await listFiles(dir)) {
    if (!TEXT_EXTENSIONS.some((extension) => file.endsWith(extension))) continue
    const before = await readFile(file, 'utf8')
    let text = before
    for (const [pattern, replacement] of rules) text = text.replace(pattern, replacement)
    if (text === before) continue
    await writeFile(file, text)
    changed.push(file.slice(dir.length + 1))
  }
  return changed.sort()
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

  // A declared `meta.detail` whose document did not travel would replace the README
  // fallback with a Retry error on the plugin's details page.
  for (const locale of ['en', 'zh']) {
    const file = resolve(dir, 'locale', `${locale}.json`)
    if (!existsSync(file)) continue
    await editJson(file, (json) => {
      if (json?.meta !== null && typeof json.meta === 'object') delete json.meta.detail
    })
  }

  await writeFile(resolve(dir, 'tsdown.config.ts'), HOST_ONLY_TSDWN(name))
  await writeFile(resolve(dir, 'vitest.config.ts'), HOST_ONLY_VITEST)

  // The README describes the two halves; a host-only package has one. Replace the
  // file tree and drop the browser bullets rather than leaving a lying document.
  // The screenshots show a browser tab, so the images go for this shape too.
  await stripScreenshots(dir)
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
    for (const [pattern, replacement] of HOST_ONLY_README_RULES[file] ?? []) text = text.replace(pattern, replacement)
    // The screenshots show a browser tab; `docs/images` is dropped for this shape.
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
    console.log(`Usage: node scripts/scaffold.mjs <out-dir> --name @scope/name [--title "Display title"] [--host-only] [--screenshots] [--verify]

  <out-dir>        empty or nonexistent directory to generate into
  --name           the new npm package name (also drives the locale namespace and tab kind)
  --title          human title written into the Plugin Manager metadata and every locale label
                   (default: the bare package name)
  --host-only      generate a Host-only plugin: no src/client, no dsh.client, no client build
  --screenshots    keep the template's docs/images and the README section that embeds them;
                   off by default, because those pictures show the template's own tab
  --verify         run pnpm install/test/typecheck/build/smoke in the generated directory`)
    process.exit(options.help ? 0 : 1)
  }

  const out = resolve(options.out)
  assertValidName(options.name)
  const rawTitle = options.title ?? bareName(options.name)
  // Check control characters before trimming: a trailing newline must not be silently
  // accepted just because `trim()` would remove it.
  if (TITLE_CONTROL.test(rawTitle)) throw new Error('display title must not contain line breaks or control characters')
  const title = rawTitle.trim()
  if (title.length === 0) throw new Error('display title must not be empty')
  assertValidTitle(title)

  const current = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8')).name
  if (current === options.name) throw new Error('the new name equals the source package name')
  if (existsSync(out)) {
    const entries = await readdir(out)
    if (entries.length > 0) throw new Error(`${out} is not empty`)
  }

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

  // The Remote namespace and the slash command travel with the package: two plugins
  // generated from this template must not both answer as `remote.starter` / `/starter`.
  const source = await readSourceNamespace(ROOT)
  const namespace = identifierName(options.name)
  const command = qualifiedName(options.name)
  const names = await rewriteNamespace(out, { from: source.namespace, to: namespace, command })

  // A generated package must not point at the starter's repository, and must not keep
  // a script whose file did not travel.
  await editJson(resolve(out, 'package.json'), (manifest) => {
    delete manifest.repository
    delete manifest.homepage
    delete manifest.bugs
    delete manifest.scripts?.scaffold
    manifest.description = options.hostOnly
      ? `${title} — Host-only DSH plugin (no browser half).`
      : `${title} — DSH plugin built from the starter template.`
  })

  await scrubOrigin(out)
  await dropStarterDocs(out)
  if (options.hostOnly) await makeHostOnly(out, { name: options.name, title })
  else if (!options.screenshots) await stripScreenshots(out)
  await trimGeneratedReadme(out, { screenshots: !options.hostOnly && options.screenshots })
  // The README claims about step 05 and the generator are false in every generated
  // shape; the host-only pass above already rewrote its own, larger set of claims.
  if (!options.hostOnly) await trimGeneratedClaims(out)
  const display = await rewriteDisplayIdentity(out, { title, command, hostOnly: options.hostOnly })

  const touched = [...rewritten.keys()].sort()
  console.log(`generated ${options.name} in ${out}`)
  console.log(`  shape: ${options.hostOnly ? 'host-only' : 'host + browser'}${options.screenshots && !options.hostOnly ? ' (template screenshots kept)' : ''}`)
  console.log(`  title: ${title}`)
  console.log(`  identity rewritten in ${touched.length} file(s): ${touched.join(', ')}`)
  console.log(`  display identity written in ${display.length} file(s): ${display.join(', ')}`)
  console.log(`  service identity: remote.${namespace} / /${command} (${names.length} file(s))`)
  console.log(`  screenshots: ${options.hostOnly || options.screenshots ? (options.hostOnly ? 'removed (host-only)' : 'kept') : 'removed'}`)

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
