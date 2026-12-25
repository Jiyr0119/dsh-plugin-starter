# {{TITLE}}

A DeepSeek Harness plugin with both halves wired: a right-sidebar panel and the Host Remote method it calls.

Open the tab from the right sidebar's guide page (or the tab strip), type a name, and press **Greet**: the panel sends one unary `greet` call to the Host, which answers with a greeting built from its configured prefix and the current timestamp. The panel shows the loading state, announces the reply in a live region (`role="status"`), and reports failures in an alert (`role="alert"`).

The plugin is a clean starting point: Host `Config`, one unary Typert Remote method, one keyed `plugin-`-prefixed sidebar tab, eight locale dictionaries, a Host smoke check, a client-bundle smoke check (including CSS hot-update), a DOM test and an apply-safety test. Replace the example greeting with your own method; nothing else needs deleting first.

## Requirements

| Tool | Why |
| --- | --- |
| Node.js 22+ | the build and tests run on it |
| pnpm 11 | these scripts |
| DSH 0.3.0-rc.x | provides the sidebar, slot and Remote services, plus the `dsh` CLI used by `preflight` |

## Develop

```sh
pnpm install
pnpm test        # Host, Remote codec, identity, locale, style, client-entry and DOM cases
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # loads both built bundles and runs apply() on recording stub contexts
pnpm check:build # proves every manifest export exists after the build
pnpm preflight   # installs into a throwaway profile and checks the row composes (needs the dsh CLI)
pnpm compat --dsh next --dry-run   # which versions would another DSH line pin?
```

The two test projects are declared in `vitest.config.ts`: `node` for the Host, codecs, identity, locales, styles and client-entry guards, and `dom` (jsdom + React Testing Library) for `test/dom/panel.test.tsx`.

## Try it in DSH

`pnpm preflight` is the safe check: it installs this package into a throwaway `DSH_HOME`, runs `dsh --dump-config` and asserts that the composition row (`id: '{{SLUG}}'`, the `plugin-`-prefixed slug) and the package name are present.

To try it in a real profile, build first and add the checkout as a local dependency:

```sh
pnpm build
dsh plugin --profile web add -w "file:$PWD"
```

Then open the right sidebar: the tab reads **{{TITLE}}** and appears on the guide page. The tab kind is `{{SLUG}}`, so a package named `guide` becomes `plugin-guide` and can never take over the shipped guide page. A profile without the `sidebar.right.pane.tab` slot declaration keeps the tab unmounted but the plugin still loads; the Host side is registered as the `{{NAMESPACE}}` Cordis service, reachable from the client as `remote.{{NAMESPACE}}`.

## What is in the package

```
src/
  index.ts                 Host entry: Config (greeting) + apply() registers the Remote service
  shared.ts                package name, Remote namespace, plugin- tab kind, wire types
  host/remote.ts           GreetingService: @Remote greet({ name }) → { message, at }
  client/index.tsx         browser entry: locale dictionaries, keyed sidebar tab, Remote mount
  client/remote.ts         handwritten greet descriptor + strict codecs + callGreet()
  client/panel.tsx         the panel UI: input, submit, loading, reply, error
  client/panel.module.css  token-only styles, narrow-pane wrapping, focus rings
  client/locales.ts        8 language dictionaries
  client/register-slot.ts  safe keyed slot registration (priority, duplicate guards, cleanup)
test/
  host.test.ts             Config + greet behavior: defaults, validation, cancellation
  remote.test.ts           descriptor shape, codecs, callGreet failure mapping
  identity.test.ts         npm name, bundle id, plugin- row id, namespace, locales and README agree
  locales.test.ts          8-language key parity and every key the panel asks for
  style.test.ts            token-only colours, narrow-pane wrapping, focus rings, live region stays rendered
  client.test.ts           apply safety: duplicate apply, throwing registrations, inherited Remote face, cleanup
  dom/panel.test.tsx       input → click → result, form submit, loading, error states
  dom/setup.ts             Testing Library cleanup for the jsdom project
locale/{en,zh}.json        Plugin Manager title and description
icon.svg                   exported as ./icon
scripts/
  smoke-client.mjs         loads lib/client.js, runs apply() on a stub ctx, checks tab + Remote + CSS hot update
  smoke-host.mjs           loads lib/index.js, resolves Config, calls greet() on a real Cordis context
  check-build.mjs          proves every manifest export exists after `pnpm build`
  preflight.mjs            installs into a throwaway profile and checks the row composes
  compat.mjs               points the platform devDependencies at another DSH line
cordis.patch.yml           composition row (quoted id + package name)
tsdown.config.ts           Host ESM + client CJS bundle, CSS Modules inline, decorator lowering
tsconfig.json              typecheck + test config
tsconfig.build.json        declaration emit into lib/types
vitest.config.ts           node + jsdom test projects
package.json
README.md / README.zh.md
LICENSE
.github/workflows/         ci.yml, compat.yml, publish.yml
```

## Customize

- **The greeting**: `Config` in `src/index.ts` declares `greeting` (default `Hello`). The Host trims it, falls back to `Hello` when blank and cuts it to `GREETING_MAX` characters. Change the default there; the settings form edits it per profile, and the panel shows whatever the Host answers.
- **The Host method**: `greet` lives in `src/host/remote.ts` on the `GreetingService` (`@Remote` methods need simple parameter names plus a trailing `signal`). Add another `@Remote` method beside it, then describe it in `src/client/remote.ts` and call it from the panel.
- **The panel UI**: `src/client/panel.tsx` holds the form, the loading state, the live status region and the alert; `src/client/panel.module.css` holds the styles (alias tokens only, focus rings on the input and button, a full-width button below 390px). `src/client/index.tsx` is the only platform-facing file: it registers the dictionaries, the keyed slot entries and the Remote contribution.
- **Names and identity**: the bundle id is the full package name (`{{PACKAGE_NAME}}`); the tab kind, composition row id and exported plugin name are the `plugin-`-prefixed slug `{{SLUG}}` (the prefix keeps a package named `guide` from taking over the shipped guide page); the Typert namespace is `{{NAMESPACE}}`, the package-name slug in camelCase with a `p` prefix if it would otherwise be an `Object.prototype` member (`constructor` → `pconstructor`, so `remote.<namespace>` can never resolve an inherited property); the tab id is the package name. `test/identity.test.ts` fails when the manifest, `tsdown.config.ts`, `cordis.patch.yml`, `src/shared.ts` and the READMEs drift.
- **Display metadata**: `locale/en.json` and `locale/zh.json` hold the title and description Plugin Manager shows without activating the plugin; `icon.svg` is the plugin icon. `package.json` exports `./locale/*.json` and `./icon`, and ships them through `files`.
- **Platform packages**: `@deepseek-ai/cordis`, `@deepseek-ai/dsh-typert-protocol` and `@deepseek-ai/dsh-client-ui-sidebar-right` are devDependencies and stay external in the build — the DSH runtime resolves them from its own install tree. React is a peer dependency provided by the browser module table; `@deepseek-ai/schemastery` is the one runtime dependency (the Host `Config` schema).

## Checks

- `pnpm test` runs the Host, codec, identity, locale, style, client-entry and DOM cases; `pnpm typecheck` checks both halves.
- `test/identity.test.ts` pins the package name, bundle id, `plugin-`-prefixed composition row and tab kind, prototype-safe namespace, tab ids, locale metadata and README together.
- `test/client.test.ts` drives `apply()` against stub contexts: a duplicate apply does not double-register, a throwing tab-type or slot registration does not make `apply()` throw, an inherited prototype member is never adopted as the Remote face, and teardown releases every registration.
- `.github/workflows/ci.yml` runs test, typecheck, build, `check:build`, `smoke` and `preflight`; `compat.yml` re-asks the question for another DSH line; `publish.yml` publishes a `v*` tag through npm trusted publishing.

## License

MIT — see `LICENSE`.
