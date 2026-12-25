import js from '@eslint/js'
import boundaries from 'eslint-plugin-boundaries'
import i18next from 'eslint-plugin-i18next'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import prettier from 'eslint-config-prettier'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const HEX_COLOR = '/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/'
const BRAND_PACKAGE = ['@app/brand', '@app/brand/*']
const COLOR_UTILITY =
  '(bg|text|border|ring|fill|stroke|from|via|to|outline|shadow|decoration|accent|caret|divide)'
const ARBITRARY_COLOR = `/(-\\[(#|rgba?\\(|hsla?\\(|hwb\\(|oklch\\(|oklab\\(|lab\\(|lch\\(|color:)|\\b${COLOR_UTILITY}-\\[[a-z]+\\]|\\[color:)/`

const inStrings = (regex, message) => [
  { selector: `Literal[value=${regex}]`, message },
  { selector: `TemplateElement[value.raw=${regex}]`, message },
]

const STORAGE = 'What the app remembers goes through the bridge'

const SOURCE_SYNTAX = [
  ...inStrings(HEX_COLOR, 'Colors live in src/app/theme/theme.css'),
  ...inStrings(ARBITRARY_COLOR, 'Colors come from the theme tokens (src/app/theme/theme.css)'),
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'No dangerouslySetInnerHTML: render text as text',
  },
]

const STORAGE_SYNTAX = {
  selector:
    'MemberExpression[object.name=/^(window|globalThis|self)$/][property.name=/^(localStorage|sessionStorage)$/]',
  message: STORAGE,
}

export default defineConfig([
  globalIgnores(['dist', 'test-results']),

  { linterOptions: { noInlineConfig: true } },

  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', 'src/test/**'],
    rules: {
      'no-restricted-syntax': ['error', ...SOURCE_SYNTAX, STORAGE_SYNTAX],
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: STORAGE },
        { name: 'sessionStorage', message: STORAGE },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': {
        typescript: { alwaysTryTypes: true, project: './tsconfig.app.json' },
      },
      'boundaries/flag-as-external': { customSourcePatterns: [...BRAND_PACKAGE, '@app/core'] },
      'boundaries/elements': [
        { type: 'app', pattern: 'src/app', partialMatch: false },
        { type: 'shared', pattern: 'src/shared', partialMatch: false },
        {
          type: 'feature',
          pattern: 'src/features/*',
          partialMatch: false,
          capture: ['featureName'],
        },
        { type: 'entry', pattern: 'src', partialMatch: false },
      ],
    },
    rules: {
      ...boundaries.configs.strict.rules,
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'entry' } },
              allow: { to: { element: { types: ['app', 'shared'] } } },
            },
            {
              from: { element: { type: 'app' } },
              allow: [
                { to: { element: { types: ['app', 'shared'] } } },
                {
                  to: {
                    element: { type: 'feature', fileInternalPath: 'index.{ts,tsx}' },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'feature' } },
              allow: [
                { to: { element: { type: 'shared' } } },
                {
                  to: {
                    element: {
                      type: 'feature',
                      captured: { featureName: '{{ from.element.captured.featureName }}' },
                    },
                  },
                },
              ],
            },
            {
              from: { element: { type: 'shared' } },
              allow: { to: { element: { type: 'shared' } } },
            },
          ],
        },
      ],
    },
  },

  {
    files: ['src/features/**/*.{ts,tsx}', 'src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: BRAND_PACKAGE,
              message: '@app/brand is read only by src/app and the entry: use the theme tokens.',
            },
          ],
        },
      ],
    },
  },

  {
    files: ['src/app/**/*.tsx', 'src/features/**/*.tsx'],
    ignores: ['**/*.test.tsx', '**/locales/**'],
    plugins: { i18next },
    rules: { 'i18next/no-literal-string': ['error', { mode: 'jsx-text-only' }] },
  },

  prettier,
])
