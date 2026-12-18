# DSH plugin pitfalls — English digest

> The full list is [`checklist.md`](checklist.md) (Chinese, 39 entries, every one from a plugin that was really
> published). This file is the English subset for the failures that are **silent**: nothing throws, nothing is
> logged, and the plugin simply does not appear, does not update, or answers a different shape. If an entry here
> and the full list disagree, the full list wins.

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
