# dsh-plugin-starter

**[English](README.md)** | [中文](README.zh.md)

A native **DeepSeek Harness (DSH)** plugin skeleton that already builds, tests, installs, and mounts. It is the
distilled scaffolding of [`dsh-workspace-explorer`](https://github.com/Jiyr0119/dsh-workspace-explorer), minus
the domain logic.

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
  with the symptom and the fix.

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
test/                 48 unit + DOM + contract cases
locale/{en,zh}.json   Plugin Manager title/description
icon.svg              exported as ./icon
scripts/smoke-client.mjs
scripts/scaffold.mjs  generate a new plugin from this one (full or host-only)
scripts/compat.mjs    point the platform dependencies at one DSH line
cordis.patch.yml      composition row
tsdown.config.ts      host (ESM) + client (CJS closure) build
```

## Quick start

```bash
pnpm install
pnpm test        # 48 cases: locales, request, config, host service, assembly, platform contract, DOM
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # loads the built bundle and calls apply() against a stub context
```

### Try the scaffold in DSH

```bash
# 1) throwaway profile: proves the patch parses and the row composes
dsh plugin --profile preflight add -w "file:$PWD"
dsh --profile preflight --dump-config | grep -A1 plugin-starter
rm -rf ~/.dsh/profiles/preflight

# 2) real profile: the tab appears under the right-sidebar guide page
dsh plugin --profile web add -w "file:$PWD"
```

Then open the right sidebar → its guide page → **Plugin Starter**, or type `/starter`.

Once published, the same plugin installs from the registry:

```bash
dsh plugin --profile web add -w @jiyr0119/dsh-plugin-starter@latest
```

## Start a new plugin from this one

```bash
# host + browser plugin
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin

# Host-only plugin: no src/client, no dsh.client, no client build
node scripts/scaffold.mjs ../my-daemon --name @me/my-daemon --host-only

# --verify runs install / test / typecheck / build / smoke inside the generated package
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --verify
```

The generator rewrites every identity string that must agree, drops the starter's own ROADMAP/CHANGELOG and
provenance lines, refuses a non-empty target, and (with `--host-only`) removes the browser half and replaces
the build, Vitest and smoke configs with their Host-only equivalents. `test/scaffold.test.ts` pins both shapes.

## Rename it by hand (the five places that must agree)

The script above does all five; this table is what it writes, for when you only need to change one.

| Place | What to change |
|---|---|
| `package.json` | `name`, `description`, `keywords` |
| `tsdown.config.ts` | `const ID = '<package name>'` |
| `src/shared.ts` | `PACKAGE_NAME`, `TAB_KIND` (and `STARTER_NAMESPACE` if you want another service key) |
| `cordis.patch.yml` | row `id`, quoted `name` |
| `src/client/index.tsx` | locale namespace `NS` |

`test/assembly.test.ts` fails if these drift apart — that is the point.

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
