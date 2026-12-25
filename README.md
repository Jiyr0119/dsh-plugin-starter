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

<!-- starter-star:start -->
<p align="center">
  ⭐ If you find this useful, give it a Star — it makes the author's day &nbsp;·&nbsp; <a href="https://github.com/Jiyr0119/dsh-plugin-starter">★ Give a Star</a>
</p>
<!-- starter-star:end -->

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
| tests | none | 285 cases: identity, locale parity, wire validation, platform contract, display metadata, DOM, contract check, install pipeline, template generation, compatibility probe |
| upgrade | users find out | daily three-leg matrix (pinned / next / alpha), cordis read from the platform's own peer |
| plugin details | README fallback | a one-image detail document (`meta.detail`) plus an icon from the shared family, both checked by the contract check |
| after install | — | the contract check reads the mounted copy and reports the failures that say nothing |

If it saves you a debugging session, a star helps the next plugin author find it.

## Screenshots

Screenshots of the panel: the live capture of v0.8.2 first, then the historical images (0.7 / legacy) kept as
layout illustrations. None of these images was re-shot for 0.9.0, 0.10.0 or 0.11.0, so none shows the in-panel
install controls or the template cards in the last step.

## Live panel

![Plugin starter v0.8.2 live panel running in DSH 0.3.0-rc.3 (Chinese UI)](docs/images/panel-v0.8.2.png)

A real capture of the **v0.8.2** build: **DSH 0.3.0-rc.3** web in an isolated profile, running
`@jiyr0119/dsh-plugin-starter` **v0.8.2** with the **Chinese UI**. It is a 1280×800 dark-theme capture of the
panel as shipped in 0.8.2: step 01 with the workspace path hidden by default (`工作区 —`, since 0.8.2), step 03
checking the installed copy against the contract rules, and the capture label in the lower-left corner naming
the plugin and version. It predates 0.9.0, 0.10.0 and 0.11.0: the **Install into DSH** controls added in 0.9.0
and the template cards added in 0.10.0/0.11.0 are not shown, and no fresh capture was taken for any of these
releases. The panel follows DSH's UI language; the English interface uses the same steps with the copy from
`locale/en.json` / `src/client/locales.ts`.

## Historical screenshots (0.7 / legacy)

The six images below are historical captures and renders from 0.7 and earlier builds, kept as
layout illustrations only — **none is a capture of the v0.8.2 build above**.

Installed into a profile, the plugin adds a star entry to the right sidebar's guide page, next to the
platform's own tools (shown here on DSH `0.2.2-rc.5`):

![Plugin Starter on the right sidebar guide page](docs/images/guide-en.webp)

Opening it registers a native tab. The panel is the template's own onboarding, in five numbered steps:
step 01 proves the unary Typert Remote call with a Host snapshot, step 02 runs the stream you can cancel,
step 03 checks the installed copy against the silent-failure rules (bundle id, composition row, exports,
packaged files, locale metadata, display metadata, engine range), and step 04 hands over the two files to
edit and the command that rebuilds them, and step 05 generates a brand-new plugin and installs it into the
running profile with one click:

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

No image here has been re-shot for 0.9.0, 0.10.0 or 0.11.0: the last step still shows the old host-only
checkbox and no install controls, while 0.9.0 added the **Install into DSH** button, 0.10.0 expanded the last
step into four template cards and 0.11.0 added the fifth (sidebar panel).

They are kept as layout illustrations only and have not been re-shot for this release; for the
current panel see [Live panel](#live-panel).

**What you get**

- **Both halves wired for real work** — a Host entry with `Config` (live-editable, persisted) and Typert Remote
  methods: unary calls for the snapshot, the installed list and the contract check, plus **cancellable
  streams** for the `watch` probe and the `install` pipeline. The browser bundle registers a **native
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
- **A new plugin from the panel, without leaving DSH** — step 05 takes a package name, a target directory, an
  optional title and one of five template cards: **Starter with a UI** (`full`), **Host-only starter**
  (`host-only`), **Slash command** (`command`), **Agent tool** (`tool`) or **Sidebar panel** (`panel`).
  **Generate** asks the Host's `scaffold` Remote to run this repository's own generator. It answers with
  `{ ok, directory, output }` — the generated directory and the tail of the combined stdout/stderr, or the
  reason it failed. The target directory must be empty or not exist yet. The clean `command` and `tool`
  templates assemble a standalone Host-only plugin, and `panel` assembles a standalone Host + browser plugin
  (right-sidebar tab + one unary Remote method) — none of them carries the starter demo, Remote service,
  install pipeline, docs, ROADMAP/CHANGELOG, generator or (for `command`/`tool`) a browser half; the
  [template table](#start-a-new-plugin-from-this-one) shows what each one contains and where to edit it.
  After a successful generation, **Install into DSH** runs the `starter.install`
  stream: `deps` (`pnpm install --ignore-workspace`) → `build` (`pnpm build`) → `register` (the profile's
  plugin manager installs the directory, enabled) → `verify` (the bundle is listed and enabled). The panel
  shows one row per stage, the localized failure reason plus the Host's own message and the output tail when a
  stage fails, with cancel and retry; on success it names the installed plugin and says when a DSH restart is
  required. Refusals and failures end the stream with a single `done` event carrying a stable `code`
  (`directory-not-allowed`, `not-generated`, `name-invalid`, `plugin-manager-unavailable`, `deps-failed`,
  `build-failed`, `register-failed`, `already-installed`, `verify-failed`, `cancelled`, `install-failed`).
  `not-generated` covers a missing/empty/non-directory target, an unreadable or invalid manifest, a manifest
  that does not declare `dsh.bundle.patch`, and a declared patch that is missing, not a file or escapes the
  plugin directory. The `deps` and `build` stages use the launcher's bundled pnpm when the profile supplies
  one (the packaged Desktop app does) and fall back to `pnpm` on `PATH`.
- **A post-build smoke check** — actually loads `lib/client.js`, asserts the bundle id, calls `apply()`
  against a stub client context, and re-runs the bundle against a page holding the old style tag to prove a
  hot update replaces the CSS in place.
- **Docs with the pitfalls** — [`docs/checklist.md`](docs/checklist.md) lists every trap this scaffold encodes,
  with the symptom and the fix — including the install-pipeline and template ones (bundled pnpm, canonical
  path boundaries, `installBundle` results, `listBundles` verification, platform packages in clean templates,
  derived command/tool/panel names, the `plugin-` tab-kind prefix, prototype-safe Remote namespaces,
  clean-client build and slot/Remote wiring, apply-safety tests);
  [`docs/checklist.en.md`](docs/checklist.en.md) is the English digest of the ones that fail silently.

```
src/
  index.ts            Host entry: Config + one service
  host/config.ts      live settings reads (volatile getters)
  host/remote.ts      Typert Remote service (@Remote unary methods + watch/install streams)
  host/request.ts     dependency-free request validation (unit tested)
  host/install.ts     install pipeline: deps → build → register → verify, streamed
  shared.ts           names + wire types shared by both halves
  client/index.tsx    locale + keyed slot tab (locale/inject seats) + command + Remote mount
  client/register-slot.ts  safe slot registration: explicit priority, dedupe, per-point catch
  client/panel.tsx    snapshot + probe + generator + install (DOM tested)
  client/remote.ts    handwritten descriptors: unary + streams ($mount)
  client/locales.ts   zh/en/ja/es/fr/de/ru/pt, one namespace
test/                 285 unit + DOM + contract cases
locale/{en,zh}.json   Plugin Manager title/description/detail
icon.svg              36×36 family icon, exported as ./icon
docs/DETAIL.md        the detail document meta.detail points at
docs/DETAIL.zh.md     its Chinese counterpart
docs/preview.svg      the one image both documents embed
docs/images/          README screenshots (live 0.8.2 capture + legacy en/zh images)
scripts/smoke-client.mjs
scripts/scaffold.mjs  generate a new plugin from this one (five templates)
scripts/templates/    clean template sources: shared/ + command/ + tool/ + panel-shared/ + panel/ overlays
scripts/compat.mjs    point the platform dependencies at one DSH line
cordis.patch.yml      composition row
tsdown.config.ts      host (ESM) + client (CJS closure) build
```

## Before you start

| Requirement | Why it matters | Check |
|---|---|---|
| Node ≥ 22 | `engines.node`; the Host half is plain-node ESM | `node --version` |
| pnpm (CI uses 11) | every script, the lockfile and `dsh plugin` go through pnpm | `pnpm --version` |
| DSH `0.3.0-rc.5` CLI | `dsh plugin add` installs into a profile, and the platform devDependencies are pinned to this line | `dsh --version` |

The `dsh` binary ships with the `@deepseek-ai/dsh` package (`npm i -g @deepseek-ai/dsh@0.3.0-rc.5`) or with the
Harness build you already run. It keeps profiles under `$DSH_HOME/profiles` (`~/.dsh/profiles` by default);
pointing `DSH_HOME` at a throwaway directory is what `pnpm preflight` does, so verification never touches your
real profile.

The `0.3.0-rc.5` CLI itself declares `node: ^24.22.3 || >=26.13.1`. On Node 22 npm only warns and the CLI
still runs; CI uses Node 24, which is the combination this template is verified on.

`dsh plugin add -w file:$PWD` links this checkout rather than installing a tarball, so **build before you add**:
`pnpm build`.

## Quick start

```bash
pnpm install
pnpm test        # 285 cases: locales, request, config, host service, assembly, platform contract, display metadata, DOM, install pipeline, template generation, compat probe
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
# full starter: Host + browser halves, demo panel, Remote service, install pipeline
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --title "My Plugin"

# Host-only starter: no src/client, no dsh.client, no client build
node scripts/scaffold.mjs ../my-daemon --name @me/my-daemon --template host-only

# clean slash-command plugin: one Host entry, one derived /command, no starter demo
node scripts/scaffold.mjs ../my-command --name @me/my-command --template command

# clean Agent-tool plugin: one Host entry, one example tool
node scripts/scaffold.mjs ../my-tool --name @me/my-tool --template tool

# clean sidebar-panel plugin: right-sidebar tab + Host Remote method + Config
node scripts/scaffold.mjs ../my-notes --name @me/my-notes --template panel

# --screenshots keeps the template's docs/images (full template only; they show this tab)
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --screenshots

# --verify runs install / test / typecheck / build / smoke inside the generated package
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --verify
```

`--template` takes `full` (the default), `host-only`, `command`, `tool` or `panel`. `--host-only` is still accepted as
the legacy alias for `--template host-only`, and an explicit `--template` wins when both are given.
`--screenshots` belongs to the `full` template only and is refused with the clean templates; an unknown
template is refused before the target directory is created.

| Template | `--template` | What you get | Where to edit |
|---|---|---|---|
| **Starter with a UI** | `full` (default) | The teaching starter: Host + browser halves, the five-step panel, the Remote service, the install pipeline, `docs/DETAIL*` and the full test suite | the demo panel `src/client/panel.tsx`, the Remote methods `src/host/remote.ts`, the identity in `src/shared.ts` |
| **Host-only starter** | `host-only` (legacy `--host-only`) | The starter's Host half only: `Config`, the Remote methods, the install pipeline and its tests; no browser half and no client build | `src/index.ts` / `src/host/*`, the identity in `src/shared.ts` |
| **Slash command** | `command` | A clean, standalone Host-only package: `inject ['commands']` + `ctx.commands.register(...)` with an echo-or-greet handler; the command name is derived from the package name (`@acme/echo` → `acme-echo`, also the row `id` and `/acme-echo`) | the handler in `src/index.ts` (`handler: ({ rawInput }) => CommandResult`); rename via `COMMAND_NAME` |
| **Agent tool** | `tool` | A clean, standalone Host-only package: `inject ['tools']` + `defineTool` from `@deepseek-ai/dsh-tools`, with the word/character-count example (`parameters { text }` → `{ text, length }`, rendered as `N characters: …`); the tool name is derived from the package name (`@acme/word-count` → `acme_word_count`, also the row `id`) | `defineTool({...})` in `src/index.ts` — `parameters`, `output.schema` / `render`, `execute(args)` |
| **Sidebar panel** | `panel` | A clean, standalone Host + browser package: Host `Config` (`greeting`, default `Hello`) + one unary `greet({ name })` → `{ message, at }` Remote method (validates types/length, honours abort, `RemoteError` `<namespace>/bad-request`); a right-sidebar tab registered through keyed slots under the `plugin-`-prefixed kind (`@acme/notes` → `plugin-acme-notes`) with eight locale dictionaries and a form that shows loading, the reply and errors; a handwritten unary descriptor with strict codecs + `callGreet()`; token-only CSS | the panel UI `src/client/panel.tsx`, the Host method `src/host/remote.ts`, the greeting default in `Config` (`src/index.ts`), the namespace/kind constants in `src/shared.ts` (`REMOTE_NAMESPACE`, `TAB_KIND`) |

**Derived names.** The scope participates (`@a/echo` → `a-echo` / `a_echo`), which separates the common
cross-scope collisions (`@a/x` vs `@b/x`). Names that differ only in punctuation can still fold to the same
name (`@a/b-c` and `@a-b/c` both become `a-b-c` / `a_b_c`), and the second registration then fails — pick a
distinct package name when the command or tool name has to differ. Command names use `a-z0-9_-` (`.` becomes `_`, `~`
becomes `-`, a leading digit gets a `cmd-` prefix, capped at 48 characters); tool names are snake_case
(`a-z0-9_`, a leading digit gets `t_`, capped at 60 characters, and the reserved program-entry name `run_code`
becomes `plugin_run_code`). The derived name is also the exported `name` and the `cordis.patch.yml` row `id`.
For `panel`, the bundle id stays the full package name (the client module table keys it); the tab kind,
composition row `id` and exported `name` are the **`plugin-`-prefixed** command-safe slug — the prefix is
load-bearing because a sidebar kind is a global registry key, so a package named `guide` becomes
`plugin-guide` and can never take over a shipped sidebar page. The Typert namespace is the camelCase
identifier, except that a name which is an `Object.prototype` member (or `prototype`) gets a `p` prefix, so
`remote.<namespace>` can never resolve an inherited property. Examples: `@acme/notes` → kind
`plugin-acme-notes`, namespace `acmeNotes`; `@a/todo.panel` → `plugin-a-todo_panel` / `aTodoPanel`;
`2fa-notes` → `plugin-cmd-2fa-notes` / `p2faNotes`; `guide` → `plugin-guide` / `guide`; `constructor` →
`plugin-constructor` / `pconstructor`. The client reads the mounted face as an own property
(`Object.hasOwn(remote, '<namespace>')`), and the generated Host error code is
`<namespace>/bad-request` (e.g. `acmeNotes/bad-request`).

**Clean packages.** `command` and `tool` are assembled from `scripts/templates/shared/` plus
`scripts/templates/<id>/`; `panel` layers `scripts/templates/panel-shared/` and `scripts/templates/panel/` on
top of `shared/` (later overlays replace the Host-only build/test pieces with the two-bundle ones). All of
them are assembled rather than copied from the starter and trimmed: no starter demo, sample Remote methods,
install pipeline, `docs/`, ROADMAP/CHANGELOG or generator travels, and no `pnpm-lock.yaml` is copied (the
first `pnpm install` resolves its own tree, so the shipped CI uses `--no-frozen-lockfile`). They keep `build`,
`test`, `typecheck`, `smoke`, `check:build`, `compat`, `preflight` and the three CI workflows. `command` and
`tool` are Host-only with one behavior test and one identity guard (6 and 7 cases); `panel` ships both halves,
eight locale dictionaries, node + jsdom test projects (42 cases in 7 files: Host 5, Remote 6, identity 7,
locales 5, style 4, client 8, DOM 7), an apply-safety suite (`test/client.test.ts`: duplicate apply, throwing
registrations isolated, an inherited prototype member never adopted as the Remote face, teardown releases
every registration), a client smoke check (including CSS hot-update) and a Host smoke check — and none of the
clean templates makes a case-count claim in its README. Platform packages (`@deepseek-ai/cordis` plus
`dsh-commands` / `dsh-tools` / `dsh-typert-protocol` / `dsh-client-ui-sidebar-right`) are `devDependencies`
only and stay external in the build — the DSH runtime resolves them from its own install tree; `panel` keeps
React as a peer and `@deepseek-ai/schemastery` as its one runtime dependency for `Config`. All three clean
templates passed a real `--verify` (install/test/typecheck/build/smoke) and `pnpm preflight`.

The same run is available from the panel, and the panel goes one step further: the right-sidebar tab's step 05
asks for the package name, target directory, optional title and one of the five template cards — **Starter
with a UI**, **Host-only starter**, **Slash command**, **Agent tool**, **Sidebar panel** — and generates the
package without leaving DSH. The request carries `template`; the legacy `hostOnly` flag is still accepted by
the Host (an
explicit `template` wins), and an unknown template comes back as the stable `template-invalid` code, which the
panel localizes instead of showing raw generator output. The target directory follows the same rule as the
command — empty or not there yet — and it must not sit inside this package, `~/.dsh`, the active DSH home or
the active profile, including through a symlink; the check runs on the canonical path. The launcher's
`profileContext` supplies the active profile (`dir`) and DSH home (`home`); `$DSH_HOME` and `$DSH_PROFILE_DIR`
are the fallbacks for a bare/CLI context. The optional display title (`--title`, or the panel's Display title
field) is at most 120 characters and must not contain line breaks or control characters.

After a successful generation, **Install into DSH** appears under the generation output. It opens the Host's
`starter.install` stream, which runs four ordered stages and reports each one as a `stage` event (`start` /
`ok` / `failed`, with a detail line and the child output tail on failure): `deps` (`pnpm install
--ignore-workspace`) → `build` (`pnpm build`) → `register` (the running profile's plugin manager installs the
generated directory as an enabled local bundle) → `verify` (the bundle is listed and enabled). Exactly one
`done` event ends the stream — including for refusals before any stage runs, cancellation and unexpected
errors — so the panel never sees a rejected stream. Before any command runs, the target is checked as a
generated plugin: the manifest must declare `dsh.bundle.patch`, and that patch must be a file inside the
directory (absent, not a file, or a `..`/absolute/symlinked path escaping the directory is refused as
`not-generated`). The panel renders one row per stage, localizes failures by their stable `code`
(`directory-not-allowed`, `not-generated`, `name-invalid`, `plugin-manager-unavailable`, `deps-failed`,
`build-failed`, `register-failed`, `already-installed`, `verify-failed`, `cancelled`, `install-failed`), keeps
the Host's own message as a secondary line under the localized failure, shows the failing stage's output
tail, and offers cancel and retry. A failed `register` or `verify` step carries its reason in both the stage
`output` and the `done` `message` — the manager's error code, a diagnostic excerpt, incompatible
packages/supported platforms and pending build approvals. The `deps` and `build` stages run the launcher's
bundled pnpm when the profile supplies one (`profileContext.packageManager`, as the packaged Desktop app
does) and fall back to `pnpm` on `PATH` otherwise. Only `restart-required` counts as a successful install
that needs a restart: it skips the observable `verify` check (there is nothing live to check yet), sets
`restartRequired: true` and the panel shows the restart hint. Any other `application` value — `overridden` or
an unknown future value — is reported as a failed registration (`register-failed`), never as a restart
success. Cancelling stops the pipeline before registration starts (a running `pnpm` is killed); once the
plugin manager has started registering, the call is awaited and its real outcome is reported, so a late
cancel never claims "cancelled" over an install that actually went live.

The CLI commands above only generate; they do not install anything into a profile. Add a CLI-generated package
the usual way (`dsh plugin ... add -w`), or generate it from the panel and let **Install into DSH** do it. A
generated `full` or `host-only` package ships the install code and its `install` Remote method, but hides step
05 (`canScaffold: false`) because the generator script does not travel with it.

**What the generated packages carry.** A generated `full` package keeps 258 cases (238 pass, 20 skip because
there is no generator to drive); a `host-only` package keeps 164 (144 pass, 20 skip); the clean `command`,
`tool` and `panel` packages ship 6, 7 and 42 cases. The `full` and `host-only` templates are copies of this repository with
identity rewritten: the generator rewrites every identity string that must agree — the npm name, the client
bundle id, `PACKAGE_NAME`, the composition row, the locale namespace, the tab kind, and the **display
identity**: the Plugin Manager title (`--title`, default: the bare package name), the tab/guide/command labels
in all eight locales, and the README entry name. It drops the starter's own ROADMAP/CHANGELOG/provenance
lines, its screenshots, `scripts/templates/` and the sections that only make sense in the template, refuses a
non-empty target, and (for `host-only`) removes the browser half and swaps in the Host-only build, Vitest and
smoke configs. `test/scaffold.test.ts` pins all five templates, including "no template identity survives",
"every path the generated README lists exists" and the clean-package residue lists.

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

The package ships six Remote methods: `describe`, `inspect`, `listInstalled` and `scaffold` (unary), plus
`watch` and `install` (streams). Adding your own means touching five files, in this order. The type checker
catches a missing wire type or descriptor; the locale parity test catches a missing label:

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

Two streams ship as references: `watch` is the minimal cancellable stream, and `install` (`src/host/install.ts`
plus the `install` method in `src/host/remote.ts`; the panel's install step consumes it through `callInstall`)
is the worked example of a multi-stage one. It emits a `stage` event as each step starts, succeeds or fails,
always closes with exactly one `done` event carrying a stable `code` — refusals, failures, cancellation and
unexpected errors included — puts a failed `register`/`verify` reason in both the stage `output` and the
`done` `message`, and awaits the plugin manager's real outcome once registration starts instead of racing it
against the abort signal. `test/host-install.test.ts` drives it with an injected command runner and plugin
manager, so the cases run no `pnpm` and touch no real profile.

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
| `test/host-install.test.ts` | guard | keep — the install pipeline: stage order, codes, cancellation, path boundaries |
| `test/dom/panel.test.tsx` | demo | rewrite — renders the demo panel |
| `test/dom/css-injection.test.tsx` | guard | keep — a hot update replaces the existing style tag's CSS in place |
| `test/guards.test.ts` | guard | keep — slot disposers, `apply()` never throws |
| `test/client-slots.test.ts` | guard | keep — slot ledger semantics: priority, idempotent re-apply, failure isolation |
| `test/static-guards.test.ts` | guard | keep — no literal colours, no browser globals in `shared.ts` |
| `test/docs.test.ts` | guard | keep — the two READMEs and the changelog stay in step |
| `test/inspect.test.ts` | guard | keep — the contract check reports what broke, including display metadata |
| `test/metadata.test.ts` | guard | keep — icon, detail document and preview stay shippable |
| `test/host-scaffold.test.ts` | starter-only | generator cases skip in a generated package; the argument-plumbing and refusal cases still run |
| `test/dom/star.test.tsx` | starter-only | does not travel into a generated package; pins the starter's own Star ask and README CTA |
| `test/scaffold.test.ts` | starter-only | does not travel into a generated package; pins all five templates and the clean-package residue lists |

## Compatibility matrix

The platform packages are pinned to the line this starter was written against (`0.3.0-rc.5`). That is
what makes a build reproducible, and also what makes it blind. `.github/workflows/compat.yml` re-asks the
question daily against three legs — `pinned`, `next`, `alpha`. A leg that resolves runs
`typecheck + build + test + smoke`, so a platform break shows up as a red job instead of a user report.

```bash
pnpm compat --dsh next --dry-run   # which versions would this leg pin?
pnpm compat --dsh alpha            # rewrite package.json to that leg
pnpm compat --reset                # undo
```

The cordis range is **read from the DSH package's own peer dependency**, not guessed: `0.3.0-rc.5` declares
`@deepseek-ai/cordis ~4.2.1`, so a tree that mixes it with the previous line's `cordis 4.1.0` fails when the
Remote service is constructed — exactly the breakage the matrix exists to surface.

`pinned` (`0.3.0-rc.5`) is an exact version and always runs. `next` and `alpha` are moving dist-tags, so a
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
14. **A long-running stream reports progress as events and closes with exactly one terminal event.** `install`
    emits a `stage` event as each step starts, passes or fails, then one `done` carrying a stable `code`;
    refusals, failures, cancellation and unexpected throws close the stream the same way instead of rejecting
    it. A failed `register` or `verify` step carries its reason in both the stage `output` and the `done`
    `message`. Child processes run through `execFile` with an argument array (no shell), a timeout and the
    caller's `AbortSignal`; a cancel stops the pipeline before registration starts (killing a running command)
    and, once the manager has started registering, the call is awaited and reported as it really ended.
    Success is verified with `listBundles` rather than assumed from the install call.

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
