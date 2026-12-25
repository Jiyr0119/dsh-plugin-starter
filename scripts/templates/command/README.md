# {{TITLE}}

A Host-only DeepSeek Harness plugin that registers one slash command: `/{{DERIVED_NAME}}`.

The command runs directly against the receiving UI — no model message is created. With input it echoes the text back (`/{{DERIVED_NAME}} hello` → `Echo: hello`); with no input it greets you. That is the example; replace the handler in `src/index.ts` with your own action.

The command name is derived from the package name (`{{PACKAGE_NAME}}`), with the scope folded in: this separates the common cross-scope collisions, but names that differ only in punctuation can still fold to the same command — pick a distinct package name if the command has to differ.

## Requirements

| Tool | Why |
| --- | --- |
| Node.js 22+ | the build and tests run on it |
| pnpm 11 | these scripts; the first install writes the lockfile |
| DSH 0.3.0-rc.x | provides `ctx.commands` and the `dsh` CLI used by `preflight` |

## Develop

```sh
pnpm install
pnpm test        # behavior + identity cases
pnpm typecheck
pnpm build       # lib/index.js + lib/types
pnpm smoke       # loads lib/index.js and runs apply() against a recording stub
pnpm check:build # proves every manifest export exists after the build
pnpm preflight   # installs into a throwaway profile and checks the row composes (needs the dsh CLI)
pnpm compat --dsh next --dry-run   # which versions would another DSH line pin?
```

## Try it in DSH

`pnpm preflight` is the safe check: it installs this package into a throwaway `DSH_HOME`, runs `dsh --dump-config` and asserts that the composition row (`id: {{DERIVED_NAME}}`) and the package name are present.

To try it in a real profile, build first and add the checkout as a local dependency:

```sh
pnpm build
dsh plugin --profile web add -w "file:$PWD"
```

Then type `/{{DERIVED_NAME}} hello` in the composer. A profile without the command registry (`commands` service) will not activate this plugin — the `inject` declaration keeps it pending instead of crashing.

## What is in the package

```
src/
  index.ts               Host entry: inject ['commands'], registers /{{DERIVED_NAME}}
test/
  plugin.test.ts         behavior: registration, handler results, cleanup
  identity.test.ts       npm name, row id, metadata and README agree
locale/{en,zh}.json      Plugin Manager title and description
icon.svg                 exported as ./icon
scripts/
  smoke-host.mjs         loads lib/index.js and runs apply() against a recording stub
  preflight.mjs          installs into a throwaway profile and checks the row composes
  check-build.mjs        proves every manifest export exists after `pnpm build`
  compat.mjs             points the platform devDependencies at another DSH line
cordis.patch.yml         composition row (id + package name)
tsdown.config.ts         Host (ESM) build
tsconfig.json            typecheck + test config
tsconfig.build.json      declaration emit into lib/types
vitest.config.ts         node test project
package.json
README.md / README.zh.md
LICENSE
.github/workflows/       ci.yml, compat.yml, publish.yml
```

## Customize

- **Behavior**: edit the handler in `src/index.ts`. `CommandResult` is either `{ kind: 'success', text }` or `{ kind: 'error', text }`; `rawInput` is the text after the command name, including separator whitespace.
- **Command name**: `COMMAND_NAME` in `src/index.ts` is derived from the package name and the scope participates. `name` (the plugin name), the `cordis.patch.yml` row `id`, the locale descriptions and both READMEs must move with it — `test/identity.test.ts` fails when they drift.
- **Display metadata**: `locale/en.json` and `locale/zh.json` hold the title and description Plugin Manager shows without activating the plugin; `icon.svg` is the plugin icon. `package.json` exports `./locale/*.json` and `./icon`, and ships them through `files`.
- **Platform packages**: `@deepseek-ai/cordis` and `@deepseek-ai/dsh-commands` are devDependencies and stay external in the build — the DSH runtime resolves them from its own install tree. Do not move them into `dependencies`.

## Checks

- `pnpm test` runs the behavior and identity cases; `pnpm typecheck` checks the Host source and tests against the pinned `@deepseek-ai/dsh-commands` types.
- `test/identity.test.ts` pins the npm name, the composition row, the exported plugin name, the display metadata and the README title to each other.
- `.github/workflows/ci.yml` runs test, typecheck, build, `check:build`, `smoke` and `preflight`; `compat.yml` re-asks the question for another DSH line; `publish.yml` publishes a `v*` tag through npm trusted publishing.

## License

MIT — see `LICENSE`.
