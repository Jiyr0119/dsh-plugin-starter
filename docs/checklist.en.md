# DSH plugin pitfalls — English digest

> The full list is [`checklist.md`](checklist.md) (Chinese, 49 entries, each from a real failure in a plugin or
> in this starter's own generation/install/template pipeline). This file is the English subset for the failures that are
> **silent** or whose cause is easy to misread: nothing throws, nothing is logged, and the plugin simply does
> not appear, does not update, or answers a different shape — or an install fails for a reason the UI cannot
> name on its own. If an entry here and the full list disagree, the full list wins.

Each entry: **symptom → cause → fix**, and the guard in this repository that catches it.

## Manifest and assembly

**1. Installed, but no UI and no error**
Cause: the client bundle id differs from the npm package name. The client module table is keyed by package name,
so a mismatch mounts nothing.
Fix: write `const ID = '<package name, scope included>'` literally in `tsdown.config.ts`.
Guard: `test/assembly.test.ts`.

**2. `dsh web` dies with `bad indentation of a mapping entry`**
Cause: the scoped package name in `cordis.patch.yml` is unquoted (`@` cannot start a bare YAML scalar), or the
comment style is `/* */` instead of `#`.
Fix: `name: '@scope/pkg'` in quotes, `#` comments only, then prove it with `pnpm preflight`.

**3. The plugin is installed but behaviour is unchanged, or the row appears twice**
Cause: `dsh.bundle.patch` is missing, or the profile still holds the old row.
Fix: declare `dsh.bundle.patch: ./cordis.patch.yml`; after removing a plugin, check the composed profile for a
leftover row of the same name.

**4. Plugin Manager shows the package name, a paragraph of description and default artwork (#29)**
Cause: the bundle exports neither `./locale/*.json` (`meta`) nor `./icon`. Plugin Manager reads those *without*
activating the plugin and falls back silently.
Fix: ship `locale/en.json` + `locale/zh.json` (`meta.title`, `meta.description`), a 36×36 self-contained
`icon.svg`, declare both exports, and keep them in `files`. A generated package that inherits the template's
title is the same failure with a different cause: the display metadata must carry the package's own title.

## Build

**5. `lib/types` disappears after a build**
Cause: tsdown `clean: true` wipes `outDir` after `tsc -p tsconfig.build.json` has written the declarations.
Fix: `clean: false` and one serial `npm run build` (`tsdown && tsc`).

**6. Platform API changed, `tsc` still passes, nothing works at runtime (#30)**
Cause: client platform services are reached through handwritten structural types resolved from the runtime module
table, so the compiler never sees the real signature.
Fix: keep platform client packages as **devDependency + `import type`**, and pin the shapes in
`test/platform-contract.test.ts` with `satisfies` / `expectTypeOf`. When the platform changes, `typecheck` goes red.
Guard: `test/platform-contract.test.ts`.

**7. A stream method answers like a unary call (#31)**
Cause: the Host method says `@Remote({ mode: 'stream' })` but the client descriptor omits `mode: 'stream'`; the
call then goes through `invoke()` and returns one object instead of an iterable.
Fix: Host returns an async iterable, descriptor carries `mode: 'stream'`, cancellation stays
`{ parameter: 'signal' }` with the `AbortSignal` passed as the extra final argument.
Guard: `test/host-service.test.ts`, `test/platform-contract.test.ts`.

## Client runtime

**8. `apply()` throws and the whole front end goes blank**
Cause: web boot requires every plugin entry to activate successfully.
Fix: wrap `apply()` in try/catch, degrade with `console.warn`, and put an error boundary around the panel.
Guard: `src/client/index.tsx`, `src/client/panel.tsx`.

**9. Two copies of the UI after the service remounts (#12)**
Cause: the disposer returned by `slots.inject(name, cb)` is neither stored nor called.
Fix: keep every disposer and call it from `return () => { … }` — keyed slots especially.

**10. `ctx.inject(['remote', 'remote.xxx'])` never fires (#15)**
Cause: only the parent service was injected; the namespace is its own Cordis service and is not there yet when
the parent is ready.
Fix: inject both names and read `remote.xxx` inside the callback.

**11. A third-party Remote namespace does not exist on the client (#16)**
Cause: the platform mounts only the built-in namespaces.
Fix: mount your own with `ctx.remote.$mount(contribution)`; every codec must be `mode: 'strict'` with a `create()`
factory.

## Host / Remote

**12. `cannot parse parameter` (#17)**
Cause: source-mode reflection requires each parameter to be a single plain identifier.
Fix: keep the signature `(request, signal)` — no destructuring, no defaults, no rest parameters.

**13. Cancellation is ignored and the work runs to the end (#19)**
Cause: `signal` never reaches the operation that can stop.
Fix: `signal.throwIfAborted()`, kill child processes, and check once at the start for operations that cannot be
interrupted.

## Settings and i18n

**14. The settings form is empty, or edits do not apply (#20)**
Cause: the `Config` field is not `.volatile()`, or the Host snapshotted the value at mount time.
Fix: mark it volatile and read it through the getter on every call (`src/host/config.ts`).

**15. Raw keys in the UI, or one language silently shows Chinese (#21)**
Cause: dictionaries drifted apart, or a built-in locale id was re-registered.
Fix: `zh` is the reference dictionary, all eight keep the same key set, only your own namespace is registered,
and a missing word falls back to `en`.
Guard: `test/locales.test.ts`.

## Verification

**16. "It compiles" treated as done (#23)**
Cause: a build proves syntax only, and the runtime wiring is where the failures live.
Fix: what counts as done is unit tests, a DOM test, a real profile install with
`--dump-config`, and opening the panel once in a browser — `pnpm test && pnpm typecheck && pnpm build &&
pnpm smoke`, then `pnpm preflight`, then the browser.

## Display metadata

**17. The details page shows Retry, or a plugin row falls back to default artwork**
Cause: a declared `meta.detail` names a missing, escaping or oversized document, or the document is not one
image line — the details page shows the failure instead of the README fallback. An icon whose bytes do not
decode (or exceed 256 KiB) silently falls back to the default artwork.
Fix: keep `meta.detail` package-relative and `.md`, ship it inside `files` with one `![alt](preview.svg)`
line and a self-contained image beside it, and draw the icon at 36×36 in the family palette.
Guard: `test/metadata.test.ts`, and step 03 of the panel (`display.icon` / `display.detail`).

## Slots

**18. The second load of a plugin makes a tab — or a whole panel — vanish (#38)**
Cause: the slot ledger throws when the same cell is registered at the same priority (`single` — the slot,
`keyed` — the same key, `list` — the same id), and `slots.inject` rethrows a callback failure on the *delayed*
declaration path from a `queueMicrotask` — no plugin `catch` sees it, and a failed required client entry
takes web boot down. A market double install or a reloaded bundle hits exactly this on its second `apply()`,
and the throw aborts every registration after it.
Fix: go through `src/client/register-slot.ts` (`registerSlot`): state the `priority` explicitly (`-1` to
shadow shipped UI, `0` for your own new key/id), preflight `entries()` (own leftover = duplicate apply →
warn and skip; foreign occupant → `console.error` and skip), register inside `ctx.effect` + `slots.inject`,
and catch inside the callback. Guard the tab-type registry the same way, and list every slot owner package in
`dsh.client.inject`.
Guard: `test/client-slots.test.ts`.

## CSS modules

**19. A sibling plugin hot-updates, but its styles stay stale until a full reload (#39)**
Cause: the CSS-module injection snippet only created the `<style data-plugin-css=...>` tag when
`document.querySelector(...) === null`. A hot-updated bundle reruns the snippet while the previous bundle's
tag is still in the document, so the insertion is skipped and the old CSS remains.
Fix: look the tag up by `data-plugin-css`, reuse it when present and rewrite `textContent` only when the CSS
differs; create and append it (with `dataset.plugin` / `dataset.pluginCss`) only when missing. Keep the
`[hash]_[local]` class-name pattern. Guard: `test/dom/css-injection.test.tsx` runs the generated snippet
against a page holding the old tag, `pnpm smoke` reruns the built `lib/client.js` the same way, and
`pnpm run check:build` rejects the old `querySelector(...) === null` wrapper in the artifact.

## Install pipeline

**20. The packaged Desktop app cannot install: `pnpm: command not found` (#40)**
Cause: the `deps` and `build` stages spawn `pnpm` directly, but the packaged Desktop app does not put a
global pnpm on `PATH`; the launcher already carries its own pnpm runtime (`profileContext.packageManager`),
and only a CLI-launched profile relies on `PATH`.
Fix: run `install --ignore-workspace` and `build` through the launcher invocation (`{ command, args, env }`,
its args prepended to the command) with `execFile` and an argument array — no shell — and fall back to `pnpm`
only when the profile supplies no invocation. `--ignore-workspace` keeps the generated directory standalone so
it never rewrites a parent pnpm workspace (the generator's `--verify` installs the same way). Merge the env
overrides over the Host environment, keep the timeouts, and let the `AbortSignal` kill the child.
Guard: `test/host-install.test.ts`.

**21. A harmless-looking directory is refused, or a symlink slips into `~/.dsh` / the profile (#41)**
Cause: the boundary only covered `~/.dsh` and `DSH_HOME`: the active profile is not always under `~/.dsh` (a
custom launcher points `profileContext.dir` / `.home` elsewhere, while the old check only read
`$DSH_HOME` / `$DSH_PROFILE_DIR`), a `~/.dsh` that is itself a symlink was compared by literal name, and a
`~` inside `DSH_HOME` was never expanded. The target was canonicalised, but the protected roots were
incomplete and not all canonicalised, so a symlink could make a clean-looking name land inside a protected
directory.
Fix: expand `~`, canonicalise (walk up to the nearest existing ancestor, `realpath` it, re-append the suffix),
then check the same `protectedRoot(packageRoot, target, profile)` set for both generation and install: the
template package, `~/.dsh`, the active DSH home and the active profile — every root canonicalised too. The
active profile (`dir`) and DSH home (`home`) come from the launcher's `profileContext`; `$DSH_HOME` /
`$DSH_PROFILE_DIR` are the fallbacks for a bare/CLI context. Decide the boundary before reading the directory,
so an absent path under `~/.dsh` is `directory-not-allowed`, not `not-generated`.
Guard: `test/host-install.test.ts`.

**22. `installBundle` rejects the path, reports `already-installed`, or `overridden` is treated as "restart to apply" (#42)**
Cause: the plugin manager takes an absolute local directory, not a package name or a `~` path; an existing
bundle answers `already-installed`; a startup-only profile (no HMR) or a Host-module change only saves the
change and answers `restart-required` — it is not live yet. `overridden` does not mean "saved, waiting for a
restart": the change was not applied as expected, so treating it as a restart success promises an activation
the manager never made.
Fix: pass the canonical absolute directory to `installBundle(directory, { enabled: true })` and read
`application`: map `failed` (`error.code` / `diagnostic`, `incompatible`, `platforms`, `pendingBuilds`) to
`register-failed` or `already-installed`; treat **only** `restart-required` as success with
`restartRequired: true`, skip the observable check and show the restart hint; report `overridden` and any
unknown value as `register-failed` (naming the value in the reason), never as a restart success.
Guard: `test/host-install.test.ts`.

**23. The install says "done" but is not live; the failure/cancel reason is lost or misreported; or a non-plugin directory wastes deps/build (#43)**
Cause: the pipeline trusted the `installBundle` result without reading the manager back; the failure reason
was only in `done.message` or only in `output`, leaving the panel with a generic error; only the package name
was checked, so a missing, non-file or escaping `dsh.bundle.patch` was refused by `register` after deps and
build had already run; a failure rejected the stream or ended it without a terminal event, so the panel stayed
"running"; and once registration starts the manager may already have applied the change, so reporting a late
cancel as `cancelled` would be a lie.
Fix: before any command runs, check the target is a generated plugin — the manifest declares
`dsh.bundle.patch`, and that path (canonicalised) is a regular file inside the directory; absent, a directory,
or a `..`/absolute/symlinked path leaving it is `not-generated` without spawning `pnpm`. After
`application === 'applied'`, verify with `listBundles({ names: [name] })` that the bundle is listed,
`enabled === true` and has no `error` (otherwise `verify-failed`). A failed `register`/`verify` carries its
reason in both the stage `output` (manager code, diagnostic, incompatible packages/platforms, pending build
approvals; the verify reason text) and the `done` `message` (one-line excerpt with the code first, tail of
long logs); the panel shows the localized `code` as the headline, keeps the Host's `done.message` as a
secondary line and renders the `output` tail. End every outcome — refusals, failures, cancellation, unexpected
throws — with exactly one `done` carrying a stable `code`, render `cancelled` as stopped rather than an error,
and treat a stream that ends without `done` as `bad-response`. Cancelling stops the pipeline before
registration starts (killing a running command); once `register` has started, wait for the manager's real
outcome (`applied` → verify, `restart-required` → success with restart flag, `failed` → `register-failed`,
`cancelled` → `cancelled`), and once `applied` the change is not rolled back.
Guard: `test/host-install.test.ts`, `test/dom/panel.test.tsx`.

## Templates

**24. A clean template breaks at runtime after platform packages move into `dependencies`, or `inject` is wrong and nothing activates (#44)**
Cause: `@deepseek-ai/cordis`, the registry a clean template uses (`dsh-commands` / `dsh-tools` /
`dsh-typert-protocol` / `dsh-client-ui-sidebar-right`) are resolved by the running DSH from its own install tree;
the clean template lists them in `devDependencies` only to get types and keeps them external with `neverBundle`.
Moving them into `dependencies` (or bundling them) adds a second copy of the registry/protocol objects. The
`panel` client half also needs React from the loader module table (`react`, `react-dom`, `react/jsx-runtime`,
`react-dom/client` external, React as a peer); its one runtime dependency is `@deepseek-ai/schemastery` for the
`Config` schema. A wrong `inject` service name (`commands` / `tools` / `slots` + `locale`) leaves the plugin
pending — no error, the command, tool or panel simply never appears.
Fix: platform packages in `devDependencies` only (`@deepseek-ai/cordis` also in `peerDependencies`), all listed
in tsdown's `neverBundle`; the client bundle allows only loader externals; `inject = ['commands']` matches
`ctx.commands`, `['tools']` matches `ctx.tools`, `['slots', 'locale']` matches the panel's slot and locale
services; register inside `ctx.effect(() => ctx.commands.register(...))` / `ctx.tools.register(...)` so
unload/reload removes the registration; `test/identity.test.ts` guards the dev-only/external rule and that the
manifest only promises existing exports; `test/plugin.test.ts` / `test/host.test.ts` drive `apply` against
recording stubs; `pnpm preflight` proves the row installs and composes (it appears in `--dump-config`);
loading/activation still needs a booted DSH.
Guard: `scripts/templates/shared/test/identity.test.ts`, `scripts/templates/panel/test/identity.test.ts`,
`scripts/templates/{command,tool}/test/plugin.test.ts`, `scripts/templates/panel/test/host.test.ts`, `pnpm preflight`.

**25. Two plugins claim the same slash command or Agent tool, or the derived name is invalid (leading digit, `.`, `run_code`) (#45)**
Cause: command and tool names are keys in global registries; deriving from the bare package name (no scope)
collides; npm allows `.`, `~` and leading digits while the platform wants `/^[a-z][a-z0-9_-]*$/` for commands,
snake_case for tools, and reserves `run_code` for the PTC program entry.
Fix: fold the scope into the derived name (`@a/echo` → `a-echo` / `a_echo`); commands map `.`→`_`, `~`→`-`,
other invalid characters→`-`, prefix a leading digit with `cmd-`, cap at 48; tools map non-alphanumerics to `_`,
prefix a leading digit with `t_`, cap at 60, and turn `run_code` into `plugin_run_code`. Write the derived name
into `COMMAND_NAME` / `TOOL_NAME`, the exported `name` (= `cordis.patch.yml` row `id`), the manifest/locale
descriptions and both READMEs; each template's `test/identity.test.ts` pins them together, and the derivation
cases in the starter's scaffold suite cover uniqueness, the character sets, digit prefixes and the reserved
name.
Guard: the starter's scaffold suite, `scripts/templates/*/test/identity.test.ts`.

**26. A generated clean package still carries the starter's demo/Remote/install/docs, or `--template`, `--host-only` and `--screenshots` combine into a half-made package (#46)**
Cause: copying the whole starter and deleting files misses things (README, CI, tests, template sources,
lockfile); `--host-only` together with `--template` has no clear precedence; `--screenshots` images belong to
the `full` template only; an unknown template that creates the target before failing leaves an empty directory.
Fix: assemble `command`/`tool` from `scripts/templates/shared/` + `scripts/templates/<id>/` plus
`LICENSE`/`icon.svg`/`.gitignore`/`tsconfig.build.json` instead of copying and trimming; `panel` layers
`panel-shared/` (two-bundle build/test pieces, both smoke checks) and `panel/` on top of `shared/`, later
overlays winning. No clean template copies `pnpm-lock.yaml` (the first `pnpm install` resolves the tree), so
the shipped CI/publish/compat use `--no-frozen-lockfile` (tighten it once a lockfile is committed); let an
explicit `--template` win over the legacy `--host-only` alias (the Host bridge forwards only `--template`);
refuse `--screenshots` with a clean template; refuse an unknown template before creating the target (the Host
bridge returns the stable `template-invalid` code and the panel localizes it). The starter's scaffold suite
enforces the absent/present file lists (plus a panel residue word list banning starter demo/install/sample
Remote wording), `test/host-scaffold.test.ts` pins argument plumbing and refusals with a fake generator, and
`test/dom/panel.test.tsx` pins the five cards and `template-invalid`; the missing `--template` value error
must list all five templates (`panel` cannot sit outside a hand-written list), and the clean-template
`identity written in N file(s)` log counts the files whose placeholders were really written; all three clean
templates passed a real `--verify` (install/test/typecheck/build/smoke) and `pnpm preflight`.
Guard: the starter's scaffold suite, `test/host-scaffold.test.ts`, `test/dom/panel.test.tsx`.

**27. A clean client template builds, but the page is blank, styles or live region are wrong, or the Host `@Remote` syntax fails (#47)**
Cause: a client bundle id that differs from the npm package name mounts nothing; `dsh.client.inject` missing a
slot owner (`@deepseek-ai/dsh-client-ui-sidebar-right`) or the `locale`/`renderer` packages leaves the slot
locked; CSS Modules not inlined into `<style data-plugin-css="<package>/<file>.css">` and reused in place leave
old styles after a hot update; standard decorators (`@Remote`) not lowered fail tsdown *and* vitest at parse
time — root-level plugins in `vitest.config.ts` are not inherited by `test.projects`, so the decorator plugin
must be registered per project; bundling React, cordis or platform packages creates a second runtime copy;
hiding the live region with `.status:empty { display:none }` can remove it from the accessibility tree, so a
screen reader may miss later announcements.
Fix: pin `const ID = '<full package name>'` in `tsdown.config.ts`; the client bundle allows only loader
externals (`react`, `react/jsx-runtime`, `react-dom`, `react-dom/client`, `@deepseek-ai/cordis`); the Host
keeps platform packages external with `neverBundle`; declare `dsh.client.platform: 'web'` with every owner
package in `inject`; inline CSS Modules and reuse/rewrite the existing `<style>` tag; lower decorators with
`typescript.transpileModule` in both tsdown and vitest (`enforce: 'pre'`); keep the `role="status"` container
rendered at all times instead of hiding it with `:empty`; `test/identity.test.ts` pins the bundle id to `ID`,
`test/style.test.ts` pins token-only colours, narrow-pane wrapping, focus rings and the always-rendered status
region, `test/dom/panel.test.tsx` renders the real panel in jsdom, `smoke-client.mjs` re-runs the built
`lib/client.js` against a page holding the old style tag, and `pnpm build && pnpm smoke && pnpm preflight`
verify each layer.
Guard: `scripts/templates/panel/test/identity.test.ts`, `test/style.test.ts`, `test/dom/panel.test.tsx`,
`scripts/templates/panel-shared/scripts/smoke-client.mjs`.

**28. A clean sidebar-panel template: the tab never appears, the click does nothing, a dictionary key is missing, or an error crashes the panel / adopts a prototype member (#48)**
Cause: a keyed slot registered without `registerSlot()` (same cell + same priority throws; a duplicate apply or
delayed declaration takes the whole `apply()` down); the Remote namespace mounts asynchronously, so calling
`remote.<namespace>` before `ctx.remote.$mount(GREET_CONTRIBUTION)` and `ctx.inject(['remote', 'remote.<namespace>'])`
fails or races; reading the face as `remote.<namespace>` / a truthy check can resolve an inherited
`Object.prototype` member (`constructor`, `toString`, …) and mistake it for a mounted face; eight dictionaries
drifting apart leak raw keys; `callGreet` not separating the Host business code (`<namespace>/bad-request`),
`no-remote` and `bad-response`; a render error or a throwing `apply()` takes web boot down.
Fix: `inject = ['slots', 'locale']`; both keyed slots (`sidebar.right.pane.tab` + `.title`, key = `TAB_ID`,
priority 0) go through `registerSlot()`; mount the handwritten descriptor ($mount, `mode: 'strict'` + `create()`)
and wait for `remote.<namespace>` before rendering, then read the face with
`Object.hasOwn(remote, '<namespace>')` only (an inherited member counts as unmounted and `callGreet` reports
`no-remote`); wrap `apply()` in try/catch and the panel in an error boundary; keep eight dictionaries on one key
set (`test/locales.test.ts` asserts every key the panel asks for); `callGreet` returns `no-remote` /
`bad-response` / the Host code separately, and the panel announces the reply in an always-rendered `role="status"`
region (`aria-live="polite"`, `aria-busy` while loading) and errors in `role="alert"`; `test/remote.test.ts`
covers descriptor shape, codecs and failure mapping, `test/dom/panel.test.tsx` covers input→submit→reply,
loading and blocked double-send, error and retry, and `test/client.test.ts` drives the real `apply()` against
stub contexts: duplicate apply does not double-register, a throwing tab-type or slot registration is isolated,
an inherited prototype member is never adopted as the Remote face, and teardown releases every registration.
Guard: `scripts/templates/panel/test/remote.test.ts`, `test/client.test.ts`, `test/locales.test.ts`,
`test/dom/panel.test.tsx`, `scripts/templates/panel-shared/scripts/smoke-client.mjs`.

**29. The panel template's identity or title breaks: a tab kind takes over a shipped page, a namespace hits a prototype name, or the title breaks the dictionaries/JSDoc (#49)**
Cause: `panel` has three derived identities — the bundle id must equal the full package name (the client module
table key); the tab kind is a global registry key, so a bare slug like `guide`/`file` would take over a shipped
page, and the composition row `id` and exported `name` must match it; the Typert namespace is the property name
on `remote.<namespace>`, so `constructor`/`toString`/`__proto__` or `prototype` would resolve an
`Object.prototype` member; taking the bare package name collides across scopes and a leading digit is invalid;
a title placed in a single-quoted `locales.ts` string or a JSDoc comment breaks TypeScript when quotes,
backslashes or `*/` are not escaped, and writing a title with a replacement string lets `$&`/`$1` splice the
matched text back in.
Fix: `panel`'s kind / row `id` / exported `name` use `panelKind()` = **`plugin-` + `commandName()`** (`.`→`_`,
`~`→`-`, leading digit gets `cmd-`, cap 48); the namespace uses `identifierName()`: camelCase, with a `p` prefix
when it would be an `Object.prototype` member or `prototype` (or start with a digit); the bundle id keeps the
full package name. Examples: `@acme/notes` → `plugin-acme-notes` / `acmeNotes`; `@a/todo.panel` →
`plugin-a-todo_panel` / `aTodoPanel`; `2fa-notes` → `plugin-cmd-2fa-notes` / `p2faNotes`; `guide` →
`plugin-guide` / `guide`; `constructor` → `plugin-constructor` / `pconstructor`. `{{SLUG}}` reaches `TAB_KIND`,
the patch row `id`, the exported `name`, the `smoke-client` assertion and both READMEs; `{{NAMESPACE}}` reaches
`REMOTE_NAMESPACE`, the service/descriptor, the `remote.<namespace>` injection, the `Object.hasOwn` guard and
`<namespace>/bad-request`; `{{TITLE_LITERAL}}` emits an escaped single-quoted literal in TS and a JSON string
in JSON, `{{TITLE}}` in `.ts`/`.tsx` escapes `*/` to `*\/`, and every title write (including
`rewriteDisplayIdentity` for full/host-only) uses callback replacements; `test/identity.test.ts` pins package
name, bundle id, the `plugin-` kind prefix, row id, non-prototype namespace, tab id, locales and READMEs, and
the starter's scaffold suite covers `@acme/notes`, `@a/todo.panel`, `2fa-notes`, `guide` and `constructor`
derivations plus titles containing quotes, `*/`, `$&` and `$1`.
Guard: `scripts/templates/panel/test/identity.test.ts`, the starter's scaffold suite.
