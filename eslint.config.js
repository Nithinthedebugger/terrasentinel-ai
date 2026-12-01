import js from '@eslint/js';
import esbuild from 'esbuild';
import * as espree from 'espree';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';

/**
 * Custom ESLint parser bridging TypeScript 7.0+ (tsgo) with ESLint 10 + React/jsx-a11y rules
 * by stripping type annotations via esbuild while preserving JSX and ESM AST nodes.
 */
const tsEsbuildParser = {
  meta: { name: 'ts-esbuild-parser', version: '1.0.0' },
  parseForESLint(code, options = {}) {
    const filePath = typeof options.filePath === 'string' ? options.filePath : 'file.ts';
    const isTsx = filePath.endsWith('.tsx') || filePath.endsWith('.jsx');
    const transformed = esbuild.transformSync(code, {
      loader: isTsx ? 'tsx' : 'ts',
      jsx: 'preserve',
      format: 'esm',
      target: 'es2022',
    });

    const ast = espree.parse(transformed.code, {
      ecmaVersion: 2022,
      sourceType: 'module',
      loc: true,
      range: true,
      tokens: true,
      comment: true,
      ecmaFeatures: {
        jsx: true,
      },
    });

    return { ast };
  },
};

const noExplicitAnyPlugin = {
  rules: {
    'no-explicit-any': {
      meta: {
        type: 'problem',
        docs: { description: 'Disallow explicit any type annotations in TypeScript source.' },
        schema: [],
      },
      create(context) {
        return {
          Program(node) {
            const src = context.sourceCode.getText();
            const pattern = /(:\s*any\b|\bas\s+any\b|<any>)/g;
            let match;
            while ((match = pattern.exec(src)) !== null) {
              const loc = context.sourceCode.getLocFromIndex(match.index);
              context.report({
                node,
                loc: { start: loc, end: loc },
                message: 'Unexpected explicit "any" type; use a concrete type or "unknown".',
              });
            }
          },
        };
      },
    },
  },
};

export default [
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', '.playwright-cli/**', '*.config.*'],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'server.ts', 'serverApp.ts', 'tests/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsEsbuildParser,
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        Headers: 'readonly',
        AbortController: 'readonly',
        AbortSignal: 'readonly',
        DOMException: 'readonly',
        URL: 'readonly',
        Blob: 'readonly',
        File: 'readonly',
        FileList: 'readonly',
        Image: 'readonly',
        HTMLImageElement: 'readonly',
        HTMLCanvasElement: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLDivElement: 'readonly',
        HTMLButtonElement: 'readonly',
        HTMLAnchorElement: 'readonly',
        HTMLSelectElement: 'readonly',
        HTMLVideoElement: 'readonly',
        CanvasRenderingContext2D: 'readonly',
        HTMLElement: 'readonly',
        KeyboardEvent: 'readonly',
        queueMicrotask: 'readonly',
        Uint8Array: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        performance: 'readonly',
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'jsx-a11y': jsxA11y,
      'local-ts': noExplicitAnyPlugin,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.configs.recommended.rules,
      'local-ts/no-explicit-any': 'error',
      'no-unused-vars': 'off',
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      'jsx-a11y/label-has-associated-control': ['error', { assert: 'either' }],
    },
  },
];
