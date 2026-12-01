import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/** Bare Node.js built-in module names (without the node: protocol). */
const NODE_BUILTINS = [
  'assert', 'buffer', 'child_process', 'cluster', 'console', 'constants',
  'crypto', 'dgram', 'dns', 'domain', 'events', 'fs', 'http', 'http2',
  'https', 'inspector', 'module', 'net', 'os', 'path', 'perf_hooks',
  'process', 'punycode', 'querystring', 'readline', 'repl', 'stream',
  'string_decoder', 'sys', 'timers', 'tls', 'trace_events', 'tty', 'url',
  'util', 'v8', 'vm', 'wasi', 'worker_threads', 'zlib',
];

export default tseslint.config(
  // Apply js:recommended to all JS/TS files
  {
    ...js.configs.recommended,
    files: ['**/*.{js,mjs,cjs,ts}'],
  },
  // Apply typescript-eslint recommended to TS files
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['**/*.ts'],
  })),
  // Global TS rules
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
    },
  },
  // packages/shared: forbid Phaser and all Node built-ins
  {
    files: ['packages/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'phaser',
              message: 'Phaser must not be imported inside @creature/shared.',
            },
            ...NODE_BUILTINS.map((name) => ({
              name,
              message: `Node built-in '${name}' must not be imported inside @creature/shared.`,
            })),
          ],
          patterns: [
            {
              group: ['node:*'],
              message:
                'Node protocol imports (node:*) must not be used inside @creature/shared.',
            },
            {
              group: ['phaser*'],
              message: 'Phaser must not be imported inside @creature/shared.',
            },
          ],
        },
      ],
    },
  },
  // Ignore build outputs and generated files
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/*.js',
      '**/*.mjs',
      '**/*.cjs',
      '**/*.d.ts',
    ],
  },
);
