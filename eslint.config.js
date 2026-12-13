import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'server/dist', 'coverage', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXOpeningElement[name.name=/^(select|option|optgroup|datalist|dialog)$/]',
          message: 'Use Modal, Select, FormSelect, Combobox ou MultiSelect do design system.',
        },
        {
          selector: 'JSXOpeningElement[name.name="input"] > JSXAttribute[name.name="type"][value.value=/^(date|month)$/]',
          message: 'Use DatePicker ou FormDatePicker do design system.',
        },
        {
          selector: 'CallExpression[callee.object.name="window"][callee.property.name=/^(alert|confirm|prompt)$/]',
          message: 'Use Modal ou ConfirmDialog para diálogos no aplicativo.',
        },
        {
          selector: 'CallExpression[callee.name=/^(alert|confirm|prompt)$/]',
          message: 'Use Modal ou ConfirmDialog para diálogos no aplicativo.',
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/ui/Modal.tsx'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [{ name: '@radix-ui/react-dialog', message: 'Use Modal do design system.' }],
      }],
    },
  },
  {
    files: ['server/**/*.{ts,mjs}', 'scripts/**/*.mjs', '*.config.{js,ts}'],
    languageOptions: { globals: globals.node },
  },
  {
    // Os testes executam trechos no navegador com page.evaluate.
    files: ['server/test/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
    },
  },
)
