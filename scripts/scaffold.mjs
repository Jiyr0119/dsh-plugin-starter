#!/usr/bin/env node
/**
 * Scaffold a new plugin from this starter.
 *
 * Five templates, one command:
 *
 *   node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin
 *   node scripts/scaffold.mjs ../my-daemon  --name @me/my-daemon --host-only
 *   node scripts/scaffold.mjs ../my-command --name @me/my-command --template command
 *   node scripts/scaffold.mjs ../my-tool    --name @me/my-tool    --template tool
 *   node scripts/scaffold.mjs ../my-notes   --name @me/my-notes   --template panel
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
 * - `--template command|tool` produces a clean Host-only package from
 *   `scripts/templates/`: one Host entry (`apply`, `inject`, `name`), one behavior test,
 *   an identity guard, README/locale metadata and the build/quality scripts — with no
 *   starter demo, Remote service, install pipeline or generator left in it. The command
 *   or tool name is derived from the package name (`commandName` / `toolName`);
 * - `--template panel` produces a clean Host + browser package from
 *   `scripts/templates/{panel-shared,panel}/`: one Host Remote service with a
 *   Config-driven greeting, one right-sidebar tab calling it, a DOM test, a client
 *   bundle smoke check, and the same build/quality scaffolding as the other clean
 *   templates. Its tab kind, composition row id and exported plugin name are the
 *   `plugin-`-prefixed package-name slug (`panelKind`) — so a package named `guide`
 *   becomes `plugin-guide` and can never take over a shipped sidebar kind — its Typert
 *   namespace the camelCase identifier (`identifierName`, prototype-safe), and its
 *   bundle id the full package name;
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
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')

/** The shapes the generator can produce; mirrors `PLUGIN_TEMPLATES` in `src/shared.ts`. */
const PLUGIN_TEMPLATES = ['full', 'host-only', 'command', 'tool', 'panel']

/** Templates assembled from `scripts/templates/` as clean packages (`panel` adds a browser half). */
const CLEAN_TEMPLATES = new Set(['command', 'tool', 'panel'])

/** Where the clean-template sources live, relative to this script. */
const TEMPLATES_DIR = resolve(HERE, 'templates')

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
  // The starter's own Star ask: a generated plugin has no repository of its own, and
  // its README must not send readers to the starter's.
  { file: 'README.md', pattern: /\n?<!-- starter-star:start -->[\s\S]*?<!-- starter-star:end -->\n?/u },
  { file: 'README.zh.md', pattern: /\n?<!-- starter-star:start -->[\s\S]*?<!-- starter-star:end -->\n?/u },
  { file: 'README.md', pattern: /\n?<!-- family:start -->[\s\S]*?<!-- family:end -->\n?/u },
  { file: 'README.zh.md', pattern: /\n?<!-- family:start -->[\s\S]*?<!-- family:end -->\n?/u },
  // The comparison table and its badges describe the template, not the generated package.
  { file: 'README.md', pattern: /## Why not the official template\?\n[\s\S]*?(?=\n## |\n\*\*What you get\*\*|\n*$)/u },
  { file: 'README.zh.md', pattern: /## 为什么不直接用官方模板\?\n[\s\S]*?(?=\n## |\n\*\*你能拿到什么\*\*|\n*$)/u },
]

/**
 * The starter's own Star ask in the code it owns (panel row, styles, locale keys) is
 * delimited by `starter-star:start` / `starter-star:end` lines. Generated packages drop
 * every block: they have no repository of their own to ask a Star for.
 */
const STARTER_STAR_BLOCK = /^[^\n]*starter-star:start[^\n]*\n[\s\S]*?^[^\n]*starter-star:end[^\n]*(?:\n|$)/gmu

/** File-tree lines that describe the starter's own generator. */
const STARTER_TREE_LINES = [
  /^scripts\/scaffold\.mjs.*\n/mu,
  /^scripts\/templates\/.*\n/mu,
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
    if (token === '--template') {
      options.template = argv[++index]
      if (options.template === undefined || options.template.startsWith('-')) {
        throw new Error(`--template needs a value (${PLUGIN_TEMPLATES.join(', ')})`)
      }
      continue
    }
    if (token === '--name') { options.name = argv[++index]; continue }
    if (token === '--title') { options.title = argv[++index]; continue }
    if (token === '--out') { options.out = argv[++index]; continue }
    if (token === '--help' || token === '-h') { options.help = true; continue }
    if (token.startsWith('-')) throw new Error(`unknown flag: ${token}`)
    if (options.out === undefined) options.out = token
    else throw new Error(`unexpected argument: ${token}`)
  }
  if (options.template !== undefined && !PLUGIN_TEMPLATES.includes(options.template)) {
    throw new Error(`"${options.template}" is not a valid template (expected one of: ${PLUGIN_TEMPLATES.join(', ')})`)
  }
  return options
}

/** The resolved template: an explicit `--template` wins over the legacy `--host-only` flag. */
function resolveTemplate(options) {
  if (options.template !== undefined) return options.template
  return options.hostOnly ? 'host-only' : 'full'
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
const STARTER_ONLY_FILES = ['scripts/scaffold.mjs', 'test/scaffold.test.ts', 'test/dom/star.test.tsx', 'screenshots.json']

/** Starter-only directories: the clean-template sources never travel into a copy. */
const STARTER_ONLY_DIRS = ['scripts/templates']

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
    // Callback replacement, not a replacement string: a title may contain `$&`, `$1`
    // or a `$` + backtick sequence — in a replacement string those are substitution
    // patterns and would corrupt the generated file instead of writing the title
    // literally.
    out = out.replace(new RegExp(`(?<![/@.\\w-])${escapeRe(token)}(?![-\\w])`, 'giu'), () => title)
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
      // Callback replacement: a title is a display string, so it may contain `$&` or
      // `$1`; as a replacement string those patterns would rewrite the generated
      // literal instead of being written into it.
      text = text.replace(pattern, (_match, prefix) => `${prefix}'${escapeLiteral(title)}'`)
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
 * Drop the starter's own Star ask from the generated code: the panel row, its styles
 * and the two locale keys. The README CTA is removed by `STARTER_SECTIONS`; a generated
 * plugin has no repository of its own, so the CTA would either point at the starter's
 * or dangle.
 *
 * @param dir - the generated package.
 */
async function stripStarterStar(dir) {
  for (const file of ['src/client/panel.tsx', 'src/client/panel.module.css', 'src/client/locales.ts']) {
    const path = resolve(dir, file)
    if (!existsSync(path)) continue
    const before = await readFile(path, 'utf8')
    const next = before.replace(STARTER_STAR_BLOCK, '')
    if (next !== before) await writeFile(path, next)
  }
}

/**
 * The template's README describes the panel as five steps with a generator. A generated
 * package loses the generator (`STARTER_ONLY_FILES`), so step 05 disappears with it and
 * any sentence that promises it — or the install controls that live inside it — would
 * be false. The host-only shape has a larger, separate rewrite in `makeHostOnly`; this
 * pass runs for every shape to drop the remaining generator/install claims: the install
 * and stream example (a generated panel never renders the install step), the rule about
 * it, `--screenshots` image notes about 0.9.0 controls, and the panel line in the file
 * tree.
 *
 * @param dir - the generated package.
 */
async function trimGeneratedClaims(dir) {
  const rules = {
    'README.md': [
      // The generator capability belongs to the template, not to a generated package.
      [/^- \*\*A new plugin from the panel, without leaving DSH\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
      // The install flow lives inside step 05, which a generated package hides.
      [/for the `watch` probe and the `install` pipeline\./u, 'for the `watch` probe.'],
      // The template-generation cases are starter-only, like the generator itself.
      [/, install pipeline, template generation, compat probe/u, ', install pipeline, compat probe'],
      [/in five numbered steps:/u, 'in four numbered steps:'],
      [/, and step 05 generates a brand-new plugin and installs it into the\s+running profile with one click:/u, '.'],
      // `--screenshots` keeps the template's screenshot prose; the 0.9.0–0.11.0 notes and
      // the un-re-shot paragraph name controls a generated package does not have.
      [/ None of these images was re-shot for 0\.9\.0, 0\.10\.0 or 0\.11\.0, so none shows the in-panel\s+install controls or the template cards in the last step\./u, ''],
      [/ It predates 0\.9\.0, 0\.10\.0 and 0\.11\.0:[\s\S]*?no fresh capture was taken for any of these\s+releases\./u, ''],
      [/\nNo image here has been re-shot for 0\.9\.0, 0\.10\.0 or 0\.11\.0[\s\S]*?(?=\nThey are kept as layout illustrations)/u, ''],
      // A generated package's panel never renders the install step: the install/stream
      // example and the rule describing it would point at UI the reader cannot find.
      [/\nTwo streams ship as references:[\s\S]*?touch no real profile\.\n/u, ''],
      [/\n14\. \*\*A long-running stream reports progress[\s\S]*?assumed from the install call\.\n/u, '\n'],
      // The tree describes what the generated panel shows: generator and install are
      // hidden here, so only the snapshot and probe remain.
      [/^  client\/panel\.tsx\s+snapshot \+ probe \+ generator \+ install \(DOM tested\)$/mu,
        '  client/panel.tsx    snapshot + probe (DOM tested)'],
    ],
    'README.zh.md': [
      [/^- \*\*不离开 DSH 就能生成下一个插件\*\*[\s\S]*?(?=\n- |\n\n)/mu, ''],
      [/\(`watch` 探针、`install` 安装流水线\)/u, '(`watch` 探针)'],
      [/、安装流水线、模板生成、兼容探测/u, '、安装流水线、兼容探测'],
      [/五步按顺序排好/u, '四步按顺序排好'],
      [/第 05 步不离开 DSH 就能生成一个新插件,并一键装进\s*正在运行的 profile:/u, ''],
      [/这些图都没有为 0\.9\.0、\s*0\.10\.0 或 0\.11\.0 重拍，所以也都没有画面板内安装控件或最后一步的模板卡片。/u, ''],
      [/这张图早于 0\.9\.0、0\.10\.0 与 0\.11\.0：[\s\S]*?这几版都没有重拍。/u, ''],
      [/[，,]也没有一张\s*画出了 0\.9\.0 的安装控件或 0\.10\.0\/0\.11\.0 的模板卡片/u, ''],
      [/\n没有一张图是为 0\.9\.0、0\.10\.0 或 0\.11\.0 重拍的[\s\S]*?(?=\n它们只作版式示意)/u, ''],
      [/\n模板自带两条流作参考:[\s\S]*?不碰真实 profile。\n/u, ''],
      [/\n14\. \*\*长流程的流把进度报成事件[\s\S]*?而不是假设装上调用\s*返回了就生效。\n/u, '\n'],
      [/^  client\/panel\.tsx\s+Host 快照 \+ 可取消探针 \+ 生成 \+ 安装\(DOM 测试\)$/mu,
        '  client/panel.tsx    Host 快照 + 可取消探针(DOM 测试)'],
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
 * The scope has to participate: without it, `@a/todo-panel` and `@b/todo.panel` would
 * both reduce to `todo-panel`/`todo.panel`, so two plugins could claim the same Remote
 * namespace or slash command and collide at runtime.
 */
function qualifiedName(name) {
  return name.replace(/^@/u, '').replace(/\//u, '-').toLowerCase()
}

/**
 * Names a derived Remote namespace must never take. `remote.<namespace>` is read off an
 * object, and an own key of `Object.prototype` (`constructor`, `toString`, `__proto__`,
 * …) would let a prototype member stand in for a mounted face. `prototype` is included
 * too: it is the name a plugin author expects to be reserved, and a package called
 * `prototype` should not produce `remote.prototype` either.
 */
const PROTO_NAMES = new Set(['prototype', ...Object.getOwnPropertyNames(Object.prototype)])

/**
 * A camelCase identifier from a package name: `@acme/todo-panel` → `acmeTodoPanel`.
 * The Remote namespace has to be a plain identifier, because the client reaches it as
 * `ctx.remote.<namespace>`. A name that would be an `Object.prototype` member (or start
 * with a digit) gets a `p` prefix — `--name constructor` → `pconstructor` — so the
 * namespace can never resolve an inherited property instead of the mounted face.
 */
function identifierName(name) {
  const words = qualifiedName(name).split(/[^A-Za-z0-9]+/u).filter((word) => word.length > 0)
  const joined = words
    .map((word, index) => (index === 0
      ? word.toLowerCase()
      : `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`))
    .join('')
  return /^[A-Za-z]/u.test(joined) && !PROTO_NAMES.has(joined) ? joined : `p${joined}`
}

/**
 * Derive the slash-command name (and clean-package row id) from a package name.
 *
 * The platform accepts `/^[a-z][a-z0-9_-]*$/` and treats command names as global, so the
 * scope participates (`@a/echo` → `a-echo`), `.`/`~` become `_`/`-` (the only characters
 * the pattern has no room for), a name that would start with a digit gets a `cmd-`
 * prefix, and the result is capped so long names stay usable.
 * @param name - npm package name.
 * @returns a valid, scope-qualified command name.
 */
function commandName(name) {
  let derived = qualifiedName(name)
    .replace(/\./gu, '_')
    .replace(/~/gu, '-')
    .replace(/[^a-z0-9_-]/gu, '-')
    .replace(/-{2,}/gu, '-')
    .replace(/^[-_]+|[-_]+$/gu, '')
  if (!/^[a-z]/u.test(derived)) derived = `cmd-${derived}`
  return derived.slice(0, 48).replace(/[-_]+$/u, '')
}

/**
 * Derive the panel template's tab kind, composition row id and exported plugin name:
 * `plugin-<slug>`, where the slug is {@link commandName}.
 *
 * The `plugin-` prefix is load-bearing: a sidebar tab kind is a global registry key, so
 * a package named `guide` (or `file`, …) would otherwise register kind `guide` and take
 * over a shipped sidebar page. With the prefix it becomes `plugin-guide`. The Remote
 * namespace is not prefixed: it stays the camelCase identifier from
 * {@link identifierName}, so `remote.<namespace>` reads the same as before.
 * @param name - npm package name.
 * @returns the `plugin-`-prefixed, command-safe tab kind / row id / plugin name.
 */
function panelKind(name) {
  return `plugin-${commandName(name)}`
}

/**
 * Derive the Agent tool name (and clean-package row id) from a package name.
 *
 * Agent tool names are model-facing snake_case identifiers; the scope participates
 * (`@a/echo` → `a_echo`) so different plugins cannot claim the same tool name. A name
 * that would start with a digit gets a `t_` prefix, and the reserved PTC program-entry
 * name `run_code` is never claimed.
 * @param name - npm package name.
 * @returns a valid, scope-qualified tool name.
 */
function toolName(name) {
  let derived = qualifiedName(name)
    .replace(/[^a-z0-9]+/gu, '_')
    .replace(/^_+|_+$/gu, '')
  if (!/^[a-z]/u.test(derived)) derived = `t_${derived}`
  derived = derived.slice(0, 60).replace(/_+$/u, '')
  return derived === 'run_code' ? 'plugin_run_code' : derived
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

  // The starter's lockfile also describes the browser-half dependencies removed below.
  // Keeping it makes `pnpm install --frozen-lockfile` fail in the generated package's CI
  // (`ERR_PNPM_OUTDATED_LOCKFILE`), so the lockfile goes and the workflows stop requiring
  // one until the first local install writes the new one.
  await rm(resolve(dir, 'pnpm-lock.yaml'), { force: true })
  for (const workflow of ['ci.yml', 'publish.yml']) {
    const file = resolve(dir, '.github', 'workflows', workflow)
    if (!existsSync(file)) continue
    const body = await readFile(file, 'utf8')
    await writeFile(file, body.replaceAll('pnpm install --frozen-lockfile', 'pnpm install --no-frozen-lockfile'))
  }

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
  host/install.ts     install pipeline: deps → build → register → verify
  shared.ts           names + wire types
test/                 unit cases (request, config, host service, install pipeline, assembly)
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

/**
 * Generic files a clean package takes from this repository unchanged: the MIT license
 * (attribution kept), the family icon, ignore rules and the declaration build config.
 * The lockfile is deliberately not copied: the repository's lockfile describes the
 * starter's dependencies, while a clean package resolves its own tree on the first
 * `pnpm install` (which `--verify` runs).
 */
const CLEAN_BASE_FILES = [
  'LICENSE',
  'icon.svg',
  '.gitignore',
  'tsconfig.build.json',
]

/**
 * Copy every file of `from` into `to`, keeping relative paths. Later calls overwrite
 * earlier ones, so the shared overlay is copied before the template's own files.
 * @param from - source directory.
 * @param to - destination directory.
 */
async function overlayTree(from, to) {
  for (const file of await listFiles(from)) {
    const target = join(to, relative(from, file))
    await mkdir(dirname(target), { recursive: true })
    await cp(file, target)
  }
}

/**
 * Substitute the template placeholders in one file.
 *
 * `{{PACKAGE_NAME}}`, `{{DERIVED_NAME}}`, `{{SLUG}}` and `{{NAMESPACE}}` are ASCII
 * npm/command/tool/identifier names, safe in every format. `{{TITLE}}` is a display
 * string, so inside a `.json` file it is JSON-escaped: a title containing a quote or
 * backslash cannot break the manifest or a locale document. `{{TITLE_LITERAL}}` emits a
 * complete literal — a single-quoted TS/JS string or a JSON string — for the places
 * (the client dictionaries) where the title sits inside source code and needs quoting.
 * @param file - destination path; its extension picks the title escaping.
 * @param text - template text.
 * @param values - placeholder values, keyed without braces.
 * @returns the substituted text.
 */
function renderTemplate(file, text, values) {
  // The lookbehind keeps GitHub Actions expressions (`${{ ... }}`) out of the sweep.
  return text.replace(/(?<!\$)\{\{([A-Z_]+)\}\}/gu, (match, key) => {
    if (key === 'TITLE_LITERAL') {
      if (!Object.hasOwn(values, 'TITLE')) throw new Error(`${file} uses ${match} without a TITLE value`)
      const title = values.TITLE
      if (file.endsWith('.json')) return JSON.stringify(title)
      // A single-quoted TS/JS string literal: escape backslashes first, then quotes.
      return `'${title.replace(/\\/gu, '\\\\').replace(/'/gu, "\\'")}'`
    }
    if (!Object.hasOwn(values, key)) throw new Error(`${file} has an unknown placeholder ${match}`)
    const value = values[key]
    if (key !== 'TITLE') return value
    if (file.endsWith('.json')) return JSON.stringify(value).slice(1, -1)
    // The clean templates put the title in a JSDoc block: an unescaped `*/` would close
    // the comment early and leave uncompilable TypeScript behind.
    if (/\.tsx?$/u.test(file)) return value.replace(/\*\//gu, '*\\/')
    return value
  })
}

/**
 * Generate one of the clean templates: `command` and `tool` (Host-only) or `panel`
 * (Host + browser).
 *
 * A clean package is assembled from scratch rather than copied and trimmed: generic
 * files come from the repository, clean scaffolding from `scripts/templates/shared/`,
 * the panel's Host + browser scaffolding from `scripts/templates/panel-shared/`, and
 * the template's own files from `scripts/templates/<template>/`. Later overlays win, so
 * `panel-shared` replaces the Host-only build/test pieces with the two-bundle ones and
 * `panel` replaces `shared`'s identity test with its own. That is what keeps the
 * starter's demo, Remote service, install pipeline and generator out: they are never
 * copied in.
 *
 * Derived names: `command` and `tool` use their single registered name
 * ({@link commandName} / {@link toolName}); `panel` uses the `plugin-`-prefixed slug
 * ({@link panelKind}) for its tab kind, composition row id and exported plugin name, and
 * the prototype-safe camelCase identifier ({@link identifierName}) for its Typert
 * namespace.
 * @param out - empty destination directory.
 * @param options - template id, npm name and display title.
 * @returns the derived name, the namespace for `panel`, and the files whose placeholders
 *   were actually written (for the identity log).
 */
async function generateClean(out, { template, name, title }) {
  const derived = template === 'panel'
    ? panelKind(name)
    : template === 'tool' ? toolName(name) : commandName(name)
  const namespace = template === 'panel' ? identifierName(name) : undefined
  for (const file of CLEAN_BASE_FILES) {
    const target = resolve(out, file)
    await mkdir(dirname(target), { recursive: true })
    await cp(resolve(ROOT, file), target)
  }
  const layers = template === 'panel' ? ['shared', 'panel-shared', 'panel'] : ['shared', template]
  for (const layer of layers) await overlayTree(resolve(TEMPLATES_DIR, layer), out)

  const values = template === 'panel'
    ? { PACKAGE_NAME: name, TITLE: title, SLUG: derived, NAMESPACE: namespace }
    : { PACKAGE_NAME: name, TITLE: title, DERIVED_NAME: derived }
  /** Files whose placeholders this run replaced; `renderTemplate` may leave a file
   * untouched when its `{{` is JSX/CSS syntax rather than a placeholder. */
  const written = []
  for (const file of await listFiles(out)) {
    if (!TEXT_EXTENSIONS.some((extension) => file.endsWith(extension))) continue
    const before = await readFile(file, 'utf8')
    if (!before.includes('{{')) continue
    const after = renderTemplate(file, before, values)
    if (after === before) continue
    await writeFile(file, after)
    written.push(relative(out, file))
  }
  await scrubOrigin(out)
  return { derived, namespace, written: written.sort() }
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
    console.log(`Usage: node scripts/scaffold.mjs <out-dir> --name @scope/name [--title "Display title"] [--template full|host-only|command|tool|panel] [--screenshots] [--verify]

  <out-dir>        empty or nonexistent directory to generate into
  --name           the new npm package name (drives the Remote namespace and derived
                   command/tool names; for panel, the plugin-prefixed tab kind and row id)
  --title          human title written into the Plugin Manager metadata and the README
                   (default: the bare package name)
  --template       full (default)  the teaching starter with a browser half
                   host-only       the teaching starter's Host half only
                   command         clean Host-only plugin registering one slash command
                   tool            clean Host-only plugin registering one Agent tool
                   panel           clean Host + browser plugin: one plugin-prefixed sidebar tab calling a Host Remote method
  --host-only      legacy alias for --template host-only (an explicit --template wins)
  --screenshots    keep the template's docs/images and the README section that embeds them;
                   full template only, off by default (the pictures show the template's own tab)
  --verify         run pnpm install/test/typecheck/build/smoke in the generated directory`)
    process.exit(options.help ? 0 : 1)
  }

  const template = resolveTemplate(options)
  const clean = CLEAN_TEMPLATES.has(template)
  const hostOnly = template === 'host-only'
  if (clean && options.screenshots) throw new Error('--screenshots only applies to the full template')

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

  if (clean) {
    // Clean templates are assembled from `scripts/templates/` rather than copied and
    // trimmed: none of the starter's identity rewriting applies to them.
    const { derived, namespace, written } = await generateClean(out, { template, name: options.name, title })
    console.log(`generated ${options.name} in ${out}`)
    console.log(`  template: ${template} (clean ${template === 'panel' ? 'Host + browser' : 'Host-only'} plugin)`)
    console.log(`  title: ${title}`)
    if (template === 'panel') console.log(`  derived slug: ${derived} / namespace: ${namespace}`)
    else console.log(`  derived ${template === 'command' ? 'command' : 'Agent tool'} name: ${derived}`)
    // Count and list the files whose placeholders were really written, not a fixed
    // hand-maintained subset: package.json, tsdown.config.ts and the tests are identity
    // carriers too, and a stale count is a lie in the first output a user reads.
    console.log(`  identity written in ${written.length} file(s): ${written.join(', ')}`)
  } else {
    await mkdir(out, { recursive: true })
    await cp(ROOT, out, {
      recursive: true,
      filter: (source) => {
        const name = source.slice(source.lastIndexOf('/') + 1)
        return !EXCLUDED_DIRS.has(name) && !EXCLUDED_FILES.has(name)
      },
    })

    for (const path of STARTER_ONLY_FILES) await rm(resolve(out, path), { force: true })
    for (const path of STARTER_ONLY_DIRS) await rm(resolve(out, path), { recursive: true, force: true })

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
      manifest.description = hostOnly
        ? `${title} — Host-only DSH plugin (no browser half).`
        : `${title} — DSH plugin built from the starter template.`
    })

    await scrubOrigin(out)
    await dropStarterDocs(out)
    if (hostOnly) await makeHostOnly(out, { name: options.name, title })
    else if (!options.screenshots) await stripScreenshots(out)
    await trimGeneratedReadme(out, { screenshots: !hostOnly && options.screenshots })
    await stripStarterStar(out)
    // The README claims about step 05, the generator and the install step are false in
    // every generated shape; the host-only pass above already rewrote its own, larger set
    // of claims, and this pass drops what remains common to all shapes.
    await trimGeneratedClaims(out)
    const display = await rewriteDisplayIdentity(out, { title, command, hostOnly })

    const touched = [...rewritten.keys()].sort()
    console.log(`generated ${options.name} in ${out}`)
    console.log(`  template: ${template}${hostOnly ? '' : ' (host + browser)'}${options.screenshots && !hostOnly ? ' (template screenshots kept)' : ''}`)
    console.log(`  title: ${title}`)
    console.log(`  identity rewritten in ${touched.length} file(s): ${touched.join(', ')}`)
    console.log(`  display identity written in ${display.length} file(s): ${display.join(', ')}`)
    console.log(`  service identity: remote.${namespace} / /${command} (${names.length} file(s))`)
    console.log(`  screenshots: ${hostOnly || options.screenshots ? (hostOnly ? 'removed (host-only)' : 'kept') : 'removed'}`)
  }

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
