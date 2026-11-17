import { withVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import eslintConfigPrettier from 'eslint-config-prettier/flat'
import pluginVue from 'eslint-plugin-vue'

export default withVueTs(
  {
    ignores: [
      'node_modules/**',
      'out/**',
      'dist/**',
      'test-results/**',
      'playwright-report/**',
      // Throwaway prototypes, with their own zero-dependency build scripts.
      'docs/prototypes/**',
      // Generated from docs/design/tokens.json by scripts/build-tokens.mjs.
      'src/renderer/src/styles/tokens.css',
      'src/renderer/public/tokens.css',
    ],
  },
  pluginVue.configs['flat/recommended'],
  vueTsConfigs.recommended,
  // Prettier owns layout — attribute wrapping, tag newlines, indentation. Leaving
  // those rules on makes the two tools disagree about the same whitespace.
  eslintConfigPrettier,
  {
    rules: {
      // The renderer has no `@` prefix convention in markup; the alias exists
      // for imports only.
      'vue/multi-word-component-names': 'off',
      // Template first, so a file reads as its markup (rules/vue.md).
      'vue/block-order': ['error', { order: ['template', 'script', 'style'] }],
      // Optional props on a vendored component fall back to their variant
      // defaults, so an explicit `undefined` default would only add noise.
      'vue/require-default-prop': 'off',
      // Arrow functions throughout (rules/vue.md, rules/typescript.md). Without
      // this, `function` declarations slip in and only a reviewer notices.
      'func-style': ['error', 'expression'],
      'prefer-arrow-callback': 'error',
    },
  },
)
