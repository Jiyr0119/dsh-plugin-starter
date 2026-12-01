# dsh-plugin-starter

**[English](README.md)** | [中文](README.zh.md)

A native **DeepSeek Harness (DSH)** plugin skeleton that already builds, tests, installs, and mounts. It is the
distilled scaffolding of [`dsh-workspace-explorer`](https://github.com/Jiyr0119/dsh-workspace-explorer), minus
the domain logic.

**What you get**

- **Both halves wired** — a Host entry with `Config` (live-editable, persisted) and a **Typert Remote** method,
  plus a browser bundle that registers a **native right-sidebar tab**, a `/starter` command and eight locales.
- **The build chain that is hard to rediscover** — tsdown + lightningcss, `window.__ModuleLoader__` wrapper,
  standard-decorator lowering for the Host half, external platform modules, inline CSS modules.
- **Tests that catch the classic mistakes** — name consistency across manifest/bundler/patch, patch quoting,
  locale key parity, request validation, and a DOM test for the real panel component.
- **A post-build smoke check** — actually loads `lib/client.js`, asserts the bundle id, and calls `apply()`
  against a stub client context.
- **Docs with the pitfalls** — [`docs/checklist.md`](docs/checklist.md) lists every trap this scaffold encodes,
  with the symptom and the fix.

```
src/
  index.ts            Host entry: Config + one service
  host/config.ts      live settings reads (volatile getters)
  host/remote.ts      Typert Remote service (@Remote greet)
  host/request.ts     dependency-free request validation (unit tested)
  client/index.tsx    locale + right-sidebar tab + command + Remote mount
  client/panel.tsx    the panel component (DOM tested)
  client/remote.ts    handwritten host-for-client contribution ($mount)
  client/locales.ts   zh/en/ja/es/fr/de/ru/pt, one namespace
  shared.ts           names + wire types shared by both halves
test/                 26 unit + DOM cases
scripts/smoke-client.mjs
cordis.patch.yml      composition row
tsdown.config.ts      host (ESM) + client (CJS closure) build
```

## Quick start

```bash
pnpm install
pnpm test        # 26 cases: locales, request, config, assembly identity, DOM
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

## Rename it (the five places that must agree)

| Place | What to change |
|---|---|
| `package.json` | `name`, `description`, `keywords` |
| `tsdown.config.ts` | `const ID = '<package name>'` |
| `src/shared.ts` | `PACKAGE_NAME`, `TAB_KIND` (and `STARTER_NAMESPACE` if you want another service key) |
| `cordis.patch.yml` | row `id`, quoted `name` |
| `src/client/index.tsx` | locale namespace `NS` |

`test/assembly.test.ts` fails if these drift apart — that is the point.

## Rules this scaffold already follows

1. **`package.json` is the only manifest.** `dsh.bundle.patch`, `dsh.client.platform`, `dsh.client.inject`,
   `engines.dsh`. No `dsh.plugin.json`, no `manifest.json`.
2. **The client bundle id equals the npm package name**, including the scope. A mismatch mounts nothing.
3. **Platform packages stay external** and are resolved by the loader; the bundle-purity plugin throws if you
   import a `@deepseek-ai/dsh-client-*` module that is not a loader external. Never import the UI primitives.
4. **The Host half is plain-node ESM.** Standard decorators are lowered at build time; `@Remote` methods keep
   simple parameter names because the gateway parses them from source.
5. **Remote input is validated by the method itself.** Source-mode discovery only proves JSON-safety.
6. **`apply()` never throws.** Wrap it, degrade loudly in the console, keep DSH booting.
7. **UI uses `--dsw-alias-*` tokens and the plugin's own locale namespace**; eight languages, key parity tested.
8. **Settings live in `Config`**, `.volatile()` fields resolve to live getters — read them at call time
   (`src/host/config.ts`) instead of snapshotting at mount.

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
