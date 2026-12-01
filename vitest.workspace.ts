import { defineWorkspace } from 'vitest/config';

/**
 * Vitest workspace config.
 * Each package that has tests declares its own test root here.
 * Run all tests from the repo root: `pnpm test`
 */
export default defineWorkspace([
  {
    test: {
      name: 'shared',
      root: './packages/shared',
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  },
  {
    test: {
      name: 'server',
      root: './packages/server',
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  },
  {
    test: {
      name: 'client',
      root: './packages/client',
      include: ['src/**/*.test.ts'],
      environment: 'node',
    },
  },
  {
    test: {
      name: 'content',
      root: './packages/content',
      include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
      environment: 'node',
    },
  },
]);
