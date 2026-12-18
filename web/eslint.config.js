// @ts-check
const eslint = require('@eslint/js');
const { defineConfig, globalIgnores } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

/**
 * Forbids a module for a part of the code, in every way to import it.
 * ESLint's own rule does not look at import(), so that needs a second one.
 * A border can have another pattern for import(), because that fetches the module only when it is needed.
 */
function forbidImports(
  /** @type {{ regex: string, regexForImportCall?: string, message: string }[]} */ borders,
) {
  return /** @type {const} */ ({
    'no-restricted-imports': [
      'error',
      { patterns: borders.map(({ regex, message }) => ({ regex, message })) },
    ],
    'no-restricted-syntax': [
      'error',
      ...borders.map(({ regex, regexForImportCall = regex, message }) => ({
        selector: `ImportExpression[source.value=/${regexForImportCall.replaceAll('/', '\\u002F')}/]`,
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
      {
        // A file with ".testing" in its name is an engine for tests.
        regex: '(^|/)showroom/(?!(contract|null-showroom|[\\w-]+\\.testing)$)',
        regexForImportCall: '(^|/)showroom/(?!three-showroom$)',
        message:
          'Of the engine, Angular code may use contract.ts and null-showroom.ts. The engine itself comes with import("…/three-showroom"), so that Three.js stays out of the first download.',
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
