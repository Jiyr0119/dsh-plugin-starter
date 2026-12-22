# dsh-plugin-starter

**[English](README.md)** | [中文](README.zh.md)

<!-- badges:start -->
[![License](https://img.shields.io/github/license/Jiyr0119/dsh-plugin-starter)](LICENSE)
[![CI](https://github.com/Jiyr0119/dsh-plugin-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/Jiyr0119/dsh-plugin-starter/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jiyr0119/dsh-plugin-starter)](https://www.npmjs.com/package/@jiyr0119/dsh-plugin-starter)
[![npm downloads](https://img.shields.io/npm/dt/@jiyr0119/dsh-plugin-starter)](https://www.npmjs.com/package/@jiyr0119/dsh-plugin-starter)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.x-4c8dff)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
<!-- badges:end -->

A native **DeepSeek Harness (DSH)** plugin skeleton that already builds, tests, installs, and mounts. It is the
distilled scaffolding of [`dsh-workspace-explorer`](https://github.com/Jiyr0119/dsh-workspace-explorer), minus
the domain logic.

## Why not the official template?


The `dsh-doc` guidance gives you the file shape: a 21-line `package.json` and a hand-written `client.js`.
That is enough to load, and not enough to maintain. This repository keeps the same contract and adds the
engineering around it:

| | official template | this starter |
|---|---|---|
| source | hand-written JS + `client.js` | TSX compiled to a loader bundle + plain-node ESM |
| rename | hand-edit ~10 files | one command rewrites identity, eight locales and the README |
| build | "use your deployment tooling" | tsdown + lightningcss, `check:build`, `exports` that resolve |
| tests | none | 202 cases: identity, locale parity, wire validation, platform contract, display metadata, DOM, contract check, compatibility probe |
| upgrade | users find out | daily three-leg matrix (pinned / next / alpha), cordis read from the platform's own peer |
| plugin details | README fallback | a one-image detail document (`meta.detail`) plus an icon from the shared family, both checked by the contract check |
| after install | — | the contract check reads the mounted copy and reports the failures that say nothing |

If it saves you a debugging session, a star helps the next plugin author find it.

## Screenshots

Screenshots of the panel: the live capture of the current release first, then the historical images
(0.7 / legacy) kept as layout illustrations.

## Live panel

![Plugin starter v0.8.2 live panel running in DSH 0.3.0-rc.3 (Chinese UI)](docs/images/panel-v0.8.2.png)

A real capture of the current build: **DSH 0.3.0-rc.3** web in an isolated profile, running
`@jiyr0119/dsh-plugin-starter` **v0.8.2** (the 0.x.2 build) with the **Chinese UI**. It is a
1280×800 dark-theme capture of the panel as shipped: step 01 with the workspace path hidden by
default (`工作区 —`, since 0.8.2), step 03 checking the installed copy against the contract rules,
and the capture label in the lower-left corner naming the plugin and version. The panel follows
DSH's UI language; the English interface uses the same steps with the copy from
`locale/en.json` / `src/client/locales.ts`.

## Historical screenshots (0.7 / legacy)

The six images below are historical captures and renders from 0.7 and earlier builds, kept as
layout illustrations only — **none is a capture of the current 0.8.2 build above**.

Installed into a profile, the plugin adds a star entry to the right sidebar's guide page, next to the
platform's own tools (shown here on DSH `0.2.2-rc.5`):

![Plugin Starter on the right sidebar guide page](docs/images/guide-en.webp)

Opening it registers a native tab. The panel is the template's own onboarding, in five numbered steps:
step 01 proves the unary Typert Remote call with a Host snapshot, step 02 runs the stream you can cancel,
step 03 checks the installed copy against the silent-failure rules (bundle id, composition row, exports,
packaged files, locale metadata, display metadata, engine range), and step 04 hands over the two files to
edit and the command that rebuilds them, and step 05 generates a brand-new plugin without leaving DSH:

![Plugin starter panel: Host snapshot and a running probe stream](docs/images/panel-en.webp)

`Stop` aborts the panel's `AbortController`; the gateway forwards the signal as the method's reserved last
parameter, and the Host stops mid-loop instead of finishing the stream — the wire turns dashed and the
status line says `Cancelled`:

![The same panel after cancelling the probe stream](docs/images/cancel-en.webp)

The panel ships in all eight locales and follows the DSH UI language — the same screens in Chinese are in
[README.zh.md](README.zh.md). Because these are historical images, note how they differ from the
current build:

- The two guide-page images are live captures on DSH `0.2.2-rc.5`. The English card still shows the older
  title `Plugin Starter` and both cards show the older description; the current metadata is `Plugin starter`
  and `插件起步模板` with the descriptions in `locale/*.json`.
- The four panel/cancel images are deterministic 380px (760px at 2x) renders made during 0.8 development from
  the 0.7 component. Their contract report shows six rows where this build reports eight (the icon and detail
  checks were added later), and step 01 displays a real workspace path (`/Users/...`). Since 0.8.2 that path
  is hidden by default until `showWorkspacePath` is switched on.

They are kept as layout illustrations only and have not been re-shot for this release; for the
current panel see [Live panel](#live-panel).

**What you get**

- **Both halves wired for real work** — a Host entry with `Config` (live-editable, persisted) and two Typert
  Remote methods: a unary snapshot and a **cancellable stream**. The browser bundle registers a **native
  right-sidebar tab** whose body is a keyed slot entry carrying `locale` and an `inject` face, plus a
  `/starter` command and eight locales.
- **The build chain that is hard to rediscover** — tsdown + lightningcss, `window.__ModuleLoader__` wrapper,
  standard-decorator lowering for the Host half, external platform modules, inline CSS modules.
- **Tests that catch the classic mistakes** — name consistency across manifest/bundler/patch, patch quoting,
  locale key parity, request validation, the Host service executed end to end, a compile-time contract against
  the published platform types, and a DOM test for the real panel component.
- **Installable, not just buildable** — `locale/{en,zh}.json` display metadata with `meta.detail`, a
  `docs/DETAIL.md` document whose single image is a self-contained `docs/preview.svg`, and a family-style
  `icon.svg` export, so Plugin Manager shows a real title, description, details page and icon instead of the
  package name and default artwork.
- **A contract check the platform does not do for you** — step 03 reads the copy the profile actually mounted
  and reports the failures that produce no error anywhere else: a bundle id that differs from the package name,
  an unquoted scoped name in the patch, a missing export, a declared file that never shipped, empty locale
  metadata, a missing engine range — plus the display resources Plugin Manager reads: an icon that does not
  decode, and a detail document that is missing, oversized or has no single image. Every finding carries the
  observed value and the fix; one button copies the whole report.
- **A new plugin from the panel, without leaving DSH** — step 05 takes a package name, a target directory,
  an optional title and a host-only toggle; **Generate** asks the Host's `scaffold` Remote to run this
  repository's own generator. It answers with `{ ok, directory, output }` — the generated directory and the
  tail of the combined stdout/stderr, or the reason it failed. The target directory must be empty or not
  exist yet.
- **A post-build smoke check** — actually loads `lib/client.js`, asserts the bundle id, calls `apply()`
  against a stub client context, and re-runs the bundle against a page holding the old style tag to prove a
  hot update replaces the CSS in place.
- **Docs with the pitfalls** — [`docs/checklist.md`](docs/checklist.md) lists every trap this scaffold encodes,
  with the symptom and the fix; [`docs/checklist.en.md`](docs/checklist.en.md) is the English digest of the
  ones that fail silently.

```
src/
  index.ts            Host entry: Config + one service
  host/config.ts      live settings reads (volatile getters)
  host/remote.ts      Typert Remote service (@Remote describe + a stream)
  host/request.ts     dependency-free request validation (unit tested)
  shared.ts           names + wire types shared by both halves
  client/index.tsx    locale + keyed slot tab (locale/inject seats) + command + Remote mount
  client/register-slot.ts  safe slot registration: explicit priority, dedupe, per-point catch
  client/panel.tsx    snapshot + cancellable probe (DOM tested)
  client/remote.ts    handwritten descriptors: unary + stream ($mount)
  client/locales.ts   zh/en/ja/es/fr/de/ru/pt, one namespace
test/                 202 unit + DOM + contract cases
locale/{en,zh}.json   Plugin Manager title/description/detail
icon.svg              36×36 family icon, exported as ./icon
docs/DETAIL.md        the detail document meta.detail points at
docs/DETAIL.zh.md     its Chinese counterpart
docs/preview.svg      the one image both documents embed
docs/images/          README screenshots (live 0.8.2 capture + legacy en/zh images)
scripts/smoke-client.mjs
scripts/scaffold.mjs  generate a new plugin from this one (full or host-only)
scripts/compat.mjs    point the platform dependencies at one DSH line
cordis.patch.yml      composition row
tsdown.config.ts      host (ESM) + client (CJS closure) build
```

## Before you start

| Requirement | Why it matters | Check |
|---|---|---|
| Node ≥ 22 | `engines.node`; the Host half is plain-node ESM | `node --version` |
| pnpm (CI uses 11) | every script, the lockfile and `dsh plugin` go through pnpm | `pnpm --version` |
| DSH `0.3.0-rc.2` CLI | `dsh plugin add` installs into a profile, and the platform devDependencies are pinned to this line | `dsh --version` |

The `dsh` binary ships with the `@deepseek-ai/dsh` package (`npm i -g @deepseek-ai/dsh@0.3.0-rc.2`) or with the
Harness build you already run. It keeps profiles under `$DSH_HOME/profiles` (`~/.dsh/profiles` by default);
pointing `DSH_HOME` at a throwaway directory is what `pnpm preflight` does, so verification never touches your
real profile.

The `0.3.0-rc.2` CLI itself declares `node: ^24.22.3 || >=26.13.1`. On Node 22 npm only warns and the CLI
still runs; CI uses Node 24, which is the combination this template is verified on.

`dsh plugin add -w file:$PWD` links this checkout rather than installing a tarball, so **build before you add**:
`pnpm build`.

## Quick start

```bash
pnpm install
pnpm test        # 202 cases: locales, request, config, host service, assembly, platform contract, display metadata, DOM, compat probe
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # loads the built bundle and calls apply() against a stub context
```

`showWorkspacePath` is off by default. Turn it on in the plugin's settings form (it is a live `Config` field)
when you want step 01 to show the Host's working directory, `listInstalled` to include the profile
`node_modules` path, and the contract report to carry the inspected package root. With the default off those
fields are `null` / empty, and the copied report omits its `root` line.

### Try the scaffold in DSH

```bash
# 0) the same thing as steps 1–2, isolated and repeatable (needs the dsh CLI)
pnpm preflight

# 1) by hand: a throwaway profile, so nothing touches ~/.dsh
export DSH_HOME=$(mktemp -d)
dsh plugin --profile preflight add -w "file:$PWD"
dsh --profile preflight --dump-config | grep -A1 plugin-starter
rm -rf "$DSH_HOME"

# 2) real profile: the tab appears under the right-sidebar guide page
dsh plugin --profile web add -w "file:$PWD"
```

Then open the right sidebar → its guide page → **Plugin starter**, or type `/starter`
([what that looks like](#screenshots)).

Once published, the same plugin installs from the registry:

```bash
dsh plugin --profile web add -w @jiyr0119/dsh-plugin-starter@latest
```

## Start a new plugin from this one

```bash
# host + browser plugin
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --title "My Plugin"

# Host-only plugin: no src/client, no dsh.client, no client build
node scripts/scaffold.mjs ../my-daemon --name @me/my-daemon --host-only

# --screenshots keeps the template's docs/images (off by default: they show this tab)
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --screenshots

# --verify runs install / test / typecheck / build / smoke inside the generated package
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --verify
```

The same run is available from the panel: the right-sidebar tab's step 05 asks for the package name, target
directory, optional title and host-only shape, and generates the package without leaving DSH. The target
directory follows the same rule as the command — empty or not there yet — and it must not sit inside this
package, `~/.dsh`, or the active profile (`DSH_HOME`). The optional display title (`--title`, or the panel's
Display title field) is at most 120 characters and must not contain line breaks or control characters.

The generator rewrites every identity string that must agree — the npm name, the client bundle id,
`PACKAGE_NAME`, the composition row, the locale namespace, the tab kind, and the **display identity**: the
Plugin Manager title (`--title`, default: the bare package name), the tab/guide/command labels in all eight
locales, and the README entry name. It drops the starter's own ROADMAP/CHANGELOG/provenance lines, its
screenshots and the sections that only make sense in the template, refuses a non-empty target, and (with
`--host-only`) removes the browser half and swaps in the Host-only build, Vitest and smoke configs.
`test/scaffold.test.ts` pins both shapes, including "no template identity survives" and "every path the
generated README lists exists".

## Rename it by hand

These are the places that must agree. A generated package has already written all of them, and it answers on its
own `remote.<name>` namespace and `/<name>` command, so two plugins generated from this template do not collide.
This table is for when you only need to change one — none of it is cosmetic: `test/assembly.test.ts` fails when
the identity drifts, and the locale parity test fails when a dictionary falls behind.

| Place | What to change |
|---|---|
| `package.json` | `name`, `description`, `keywords` |
| `tsdown.config.ts` | `const ID = '<package name>'` |
| `src/shared.ts` | `PACKAGE_NAME`, `TAB_KIND`, `STARTER_NAMESPACE` (the `remote.<ns>` service key) and `COMMAND_NAME` (the `/command`, unique across contributions) |
| `cordis.patch.yml` | row `id`, quoted `name` |
| `src/client/index.tsx` | locale namespace `NS` |
| `locale/en.json`, `locale/zh.json` | `meta.title` / `meta.description` / `meta.detail` — the details page and rows Plugin Manager shows without activating |
| `src/client/locales.ts` | `tab.title`, `guide.title`, `panel.heading`, `command.label` in all eight dictionaries |
| `README.md`, `README.zh.md` | the title and the entry name in Quick start |

## Your first real feature

The demo ships two methods: `describe` (unary) and `watch` (stream). Adding your own means touching five files,
in this order. The type checker catches a missing wire type or descriptor; the locale parity test catches a
missing label:

| Step | File | What changes |
|---|---|---|
| 1 | `src/shared.ts` | the wire type; a second service namespace if you need one |
| 2 | `src/host/remote.ts` | a public method marked `@Remote` (streams: `@Remote({ mode: 'stream' })`, returns an async iterable) |
| 3 | `src/client/remote.ts` | one descriptor per method: strict codec, `cancellation: { parameter: 'signal' }`, `mode: 'stream'` for streams |
| 4 | `src/client/index.tsx` → `panel.tsx` | expose the call through the slot entry's `inject` face, then render it |
| 5 | `src/client/locales.ts` | the new labels in all eight dictionaries — the parity test fails otherwise |

Two traps cost the most time: **`mode: 'stream'` is the only field that routes a call to the gateway's stream
socket** (leave it out and a stream method answers as a unary RPC), and **the Host method's parameter names are
parsed from source**, so they stay simple identifiers — no destructuring, no defaults, no rest parameters.

Then prove it, in this order: `pnpm test` (logic), `pnpm typecheck` (descriptors and platform types),
`pnpm build && pnpm smoke` (the bundle), the install ladder in [`docs/checklist.md`](docs/checklist.md) #23
("it actually mounts"), and finally the browser once.

## Which tests to keep, which to rewrite

Most of the suite is a guard you keep forever; three files describe the demo and are supposed to go red when
you replace it. That is a signal, not a regression.

| File | Kind | What to do |
|---|---|---|
| `test/assembly.test.ts` | guard | keep — the five identity places must agree |
| `test/locales.test.ts` | guard | keep — eight dictionaries, one key set, no placeholders |
| `test/platform-contract.test.ts` | guard | keep — compiles the contribution shapes against published platform types |
| `test/config.test.ts` | guard | keep unless you change `Config` |
| `test/config-read.test.ts` | guard | keep — `.volatile()` fields must be read at call time |
| `test/compat.test.ts` | guard | keep — an unavailable `next`/`alpha` leg is skipped with a reason; `pinned` stays real and red |
| `test/request.test.ts` | demo | rewrite with your own payload validation |
| `test/host-service.test.ts` | demo | rewrite — asserts what `describe` and `watch` return |
| `test/dom/panel.test.tsx` | demo | rewrite — renders the demo panel |
| `test/dom/css-injection.test.tsx` | guard | keep — a hot update replaces the existing style tag's CSS in place |
| `test/guards.test.ts` | guard | keep — slot disposers, `apply()` never throws |
| `test/client-slots.test.ts` | guard | keep — slot ledger semantics: priority, idempotent re-apply, failure isolation |
| `test/static-guards.test.ts` | guard | keep — no literal colours, no browser globals in `shared.ts` |
| `test/docs.test.ts` | guard | keep — the two READMEs and the changelog stay in step |
| `test/inspect.test.ts` | guard | keep — the contract check reports what broke, including display metadata |
| `test/metadata.test.ts` | guard | keep — icon, detail document and preview stay shippable |
| `test/host-scaffold.test.ts` | starter-only | skips in a generated package: there is no generator to drive |
| `test/scaffold.test.ts` | starter-only | does not travel into a generated package |

## Compatibility matrix

The platform packages are pinned to the line this starter was written against (`0.3.0-rc.2`). That is
what makes a build reproducible, and also what makes it blind. `.github/workflows/compat.yml` re-asks the
question daily against three legs — `pinned`, `next`, `alpha`. A leg that resolves runs
`typecheck + build + test + smoke`, so a platform break shows up as a red job instead of a user report.

```bash
pnpm compat --dsh next --dry-run   # which versions would this leg pin?
pnpm compat --dsh alpha            # rewrite package.json to that leg
pnpm compat --reset                # undo
```

The cordis range is **read from the DSH package's own peer dependency**, not guessed: `0.3.0-rc.2` declares
`@deepseek-ai/cordis ~4.2.0`, so a tree that mixes it with the previous line's `cordis 4.1.0` fails when the
Remote service is constructed — exactly the breakage the matrix exists to surface.

`pinned` (`0.3.0-rc.2`) is an exact version and always runs. `next` and `alpha` are moving dist-tags, so a
`probe` job checks the registry first: if the tag is missing, the three platform packages disagree on it, or
the tagged version is not published yet, that leg is skipped (shown as skipped/neutral) and the probe log
prints the reason as a notice — an unpublished upstream release is not a compatibility failure. Any leg that
does resolve runs the real `typecheck + build + test + smoke` steps, and a failure there is still red: the
matrix does not use `continue-on-error`. `pnpm compat --probe next alpha` asks the same question locally
without editing `package.json`.

## Rules this scaffold already follows

1. **`package.json` is the only manifest.** `dsh.bundle.patch`, `dsh.client.platform`, `dsh.client.inject`,
   `engines.dsh`. No `dsh.plugin.json`, no `manifest.json`.
2. **The client bundle id equals the npm package name**, including the scope. A mismatch mounts nothing.
3. **Platform packages stay external** and are resolved by the loader; the bundle-purity plugin throws if you
   import a `@deepseek-ai/dsh-client-*` module that is not a loader external. Never import the UI primitives.
4. **The Host half is plain-node ESM.** Standard decorators are lowered at build time; `@Remote` methods keep
   simple parameter names because the gateway parses them from source. A **stream** method adds
   `@Remote({ mode: 'stream' })`, returns an async iterable, and its client descriptor carries `mode: 'stream'`
   — that one field is what routes the call to the gateway's stream socket instead of a unary RPC.
5. **Remote input is validated by the method itself.** Source-mode discovery only proves JSON-safety.
6. **`apply()` never throws.** Wrap it, degrade loudly in the console, keep DSH booting.
7. **UI uses `--dsw-alias-*` tokens and the plugin's own locale namespace**; eight languages, key parity tested.
8. **Settings live in `Config`**, `.volatile()` fields resolve to live getters — read them at call time
   (`src/host/config.ts`) instead of snapshotting at mount.
9. **Client state lives in `apply()`'s closure, never in module-level `let`.** The tab body is a keyed slot
   entry that receives its copy through the `locale` seat and its Host calls through the `inject` face, so a
   second client context cannot share the first one's services.
10. **Cancellation is wired end to end.** The panel aborts an `AbortController`, the gateway forwards the
    signal as the method's reserved last parameter, and the Host stops mid-stream.
11. **Client plugins run on React 19.** `react`, `react/jsx-runtime`, `react-dom` and `react-dom/client` stay
    external and come from the loader's module table; the package compiles against `@types/react` /
    `@types/react-dom` `~19.3` and declares the `^19.3.1` peer. The global `JSX` namespace is gone — import
    `type JSX` from `react` — and `useRef` needs its argument.
12. **Every slot write goes through `registerSlot()`** (`src/client/register-slot.ts`): an explicit `priority`
    with its reason beside the call, an `entries()` preflight so a second live copy skips instead of throwing,
    the controller owned by `ctx.effect`, and the register call caught inside the injection callback — the
    delayed-declaration path is a `queueMicrotask` rethrow that no plugin `try`/`catch` can see.
13. **CSS modules hot-update in place.** The bundle's `<style data-plugin-css="<package>/<file>.css">` tag is
    reused when it already exists — its `textContent` is replaced only when the CSS differs — instead of
    injecting only when no matching tag exists. A hot-updated bundle therefore shows its new styles without a
    full reload; `test/dom/css-injection.test.tsx` runs the generated snippet against a page with the old tag,
    and the post-build checks guard the real built bundle.

## Publishing

The package is already public-ready (`publishConfig.access: public`, `files` decides what ships, `lib/` is
gitignored and built by `prepublishOnly`). Publishing needs an authenticated npm session:

```bash
npm login                 # interactive; 2FA accounts need the OTP at publish time
pnpm test && pnpm typecheck && pnpm build && pnpm smoke
npm publish --access public
# or: gh release create v0.1.0 --generate-notes   → .github/workflows/publish.yml (OIDC trusted publishing)
```

The release workflow publishes from GitHub Actions with **Trusted Publishing** (no `NPM_TOKEN` secret) once the
repository is registered as a trusted publisher for the package on npmjs.com.

For the community list, see the submission section of `docs/checklist.md`.

<!-- family:start -->
## More DSH plugins by @jiyr0119

GitHub · npm:

- [Mission Deck](https://github.com/Jiyr0119/dsh-mission-deck) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck) — session-level mission card: freeze acceptance, record evidence, stale checks, verified close
- [Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-workspace-explorer) — right-sidebar file tree, search, @ references and conflict-checked editing
- [Git Review](https://github.com/Jiyr0119/dsh-git-review) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-git-review) — right-sidebar per-file diff and hunk staging
- [Service Console](https://github.com/Jiyr0119/dsh-service-console) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-service-console) — discover local services and ports, inspect/stop/restart safely
- [Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-write-gate) — human approval before write/edit/apply_patch runs
<!-- family:end -->

## License

MIT © 2026 Jiyr0119
