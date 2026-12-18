// @ts-check
const eslint = require('@eslint/js');
const { defineConfig, globalIgnores } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

/**
 * Forbids a module for a part of the code, in every way to import it.
 * ESLint's own rule does not look at import(), so that needs a second one.
 */
function forbidImports(/** @type {{ regex: string, message: string }[]} */ borders) {
  return /** @type {const} */ ({
    'no-restricted-imports': ['error', { patterns: borders }],
    'no-restricted-syntax': [
      'error',
      ...borders.map(({ regex, message }) => ({
        selector: `ImportExpression[source.value=/${regex.replaceAll('/', '\\u002F')}/]`,
        message,
      })),
    ],
  });
}

module.exports = defineConfig([
  globalIgnores(['dist/', '.angular/', '.wrangler/', 'src/app/data/api/']),
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
    },
  },
  {
    files: ['**/*.ts'],
    ignores: ['src/showroom/**'],
    rules: forbidImports([
      {
        regex: '^three(/|$)',
        message:
          'Only the engine in src/showroom/ may use Three.js. Talk to it through contract.ts.',
      },
    ]),
  },
  {
    files: ['src/showroom/**/*.ts'],
    rules: forbidImports([
      {
        regex: '^@angular/',
        message:
          'The engine is plain TypeScript, so it must not use Angular. Send an event instead.',
      },
      {
        regex: '^(\\.\\./)+app(/|$)',
        message: 'The engine must not know the Angular app. Put shared types into contract.ts.',
      },
    ]),
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {},
  },
]);
