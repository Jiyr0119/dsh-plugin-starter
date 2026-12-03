# dsh-plugin-starter

**[English](README.md)** | [中文](README.zh.md)

A native **DeepSeek Harness (DSH)** plugin skeleton that already builds, tests, installs, and mounts. It is the
distilled scaffolding of [`dsh-workspace-explorer`](https://github.com/Jiyr0119/dsh-workspace-explorer), minus
the domain logic.

## Screenshots

Installed into a profile, the plugin adds a star entry to the right sidebar's guide page, next to the
platform's own tools:

![Plugin Starter on the right sidebar guide page](docs/images/guide-en.webp)

Opening it registers a native tab. The panel reads one Host snapshot over a unary Typert Remote call, then
runs a probe stream of five ticks:

![Plugin Starter panel: Host snapshot and a running probe stream](docs/images/panel-en.webp)

`Stop` aborts the panel's `AbortController`; the gateway forwards the signal as the method's reserved last
parameter, and the Host stops mid-loop instead of finishing the stream:

![The same panel after cancelling the probe stream](docs/images/cancel-en.webp)

The panel ships in all eight locales and follows the DSH UI language — the same screens in Chinese are in
[README.zh.md](README.zh.md). Screenshots: DSH `0.2.2-rc.5` on macOS.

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
- **Installable, not just buildable** — `locale/{en,zh}.json` display metadata and an `icon.svg` export, so
  Plugin Manager shows a real title, description and icon instead of the package name and default artwork.
- **A post-build smoke check** — actually loads `lib/client.js`, asserts the bundle id, and calls `apply()`
  against a stub client context.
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
  client/panel.tsx    snapshot + cancellable probe (DOM tested)
  client/remote.ts    handwritten descriptors: unary + stream ($mount)
  client/locales.ts   zh/en/ja/es/fr/de/ru/pt, one namespace
test/                 72 unit + DOM + contract cases
locale/{en,zh}.json   Plugin Manager title/description
icon.svg              exported as ./icon
docs/images/          README screenshots (en + zh)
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
| DSH `0.2.2-rc.5` CLI | `dsh plugin add` installs into a profile, and the platform devDependencies are pinned to this line | `dsh --version` |

The `dsh` binary ships with the `@deepseek-ai/dsh` package (`npm i -g @deepseek-ai/dsh@0.2.2-rc.5`) or with the
Harness build you already run. It keeps profiles under `$DSH_HOME/profiles` (`~/.dsh/profiles` by default);
pointing `DSH_HOME` at a throwaway directory is what `pnpm preflight` does, so verification never touches your
real profile.

`dsh plugin add -w file:$PWD` links this checkout rather than installing a tarball, so **build before you add**:
`pnpm build`.

## Quick start

```bash
pnpm install
pnpm test        # 72 cases: locales, request, config, host service, assembly, platform contract, DOM
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # loads the built bundle and calls apply() against a stub context
```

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

Then open the right sidebar → its guide page → **Plugin Starter**, or type `/starter`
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
| `locale/en.json`, `locale/zh.json` | `meta.title` / `meta.description` — what Plugin Manager shows without activating |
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
| `test/request.test.ts` | demo | rewrite with your own payload validation |
| `test/host-service.test.ts` | demo | rewrite — asserts what `describe` and `watch` return |
| `test/dom/panel.test.tsx` | demo | rewrite — renders the demo panel |
| `test/guards.test.ts` | guard | keep — slot disposers, `apply()` never throws |
| `test/static-guards.test.ts` | guard | keep — no literal colours, no browser globals in `shared.ts` |
| `test/docs.test.ts` | guard | keep — the two READMEs and the changelog stay in step |
| `test/scaffold.test.ts` | starter-only | does not travel into a generated package |

## Compatibility matrix

The platform packages are pinned to the line this starter was written against (`0.2.2-rc.5`). That is
what makes a build reproducible, and also what makes it blind. `.github/workflows/compat.yml` re-asks the
question daily against three legs — `pinned`, `next`, `alpha` — running `typecheck + build + test + smoke`
on each, so a platform break shows up as a red job instead of a user report.

```bash
pnpm compat --dsh next --dry-run   # which versions would this leg pin?
pnpm compat --dsh alpha            # rewrite package.json to that leg
pnpm compat --reset                # undo
```

The cordis range is **read from the DSH package's own peer dependency**, not guessed: mixing lines
(`0.2.3-alpha.3` with `cordis 4.1.0`) fails when the Remote service is constructed, which is exactly the
breakage the matrix exists to surface.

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

## License

MIT © 2026 Jiyr0119
