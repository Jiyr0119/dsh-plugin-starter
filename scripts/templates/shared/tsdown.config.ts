/**
 * tsdown build: one Host ESM entry (`lib/index.js`); the declaration pass runs after it.
 *
 * Platform packages stay external: the DSH runtime resolves them from its own install
 * tree, and bundling them would duplicate the registry and protocol objects they own.
 */
import type { UserConfig } from 'tsdown'

/** Must match `package.json` `name`. */
const ID = '{{PACKAGE_NAME}}'

const node: UserConfig = {
  name: ID,
  entry: ['src/index.ts'],
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2022',
  fixedExtension: false,
  dts: false,
  deps: {
    // `@deepseek-ai/cordis` and the registry package this plugin injects are provided by
    // the running DSH installation; the Host bundle must not inline its own copy.
    neverBundle: ['@deepseek-ai/cordis', '@deepseek-ai/dsh-commands', '@deepseek-ai/dsh-tools'],
  },
  // Never clean `lib`: `tsc -p tsconfig.build.json` writes `lib/types` after tsdown.
  clean: false,
}

export default [node]
