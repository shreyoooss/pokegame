import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';

/**
 * Vite configuration for @creature/client.
 *
 * The alias for @creature/shared points directly at the shared package's
 * TypeScript source so Vite transpiles it in development without a separate
 * build step. pnpm workspace links alone are insufficient because Vite does
 * not apply its TS transform to files inside node_modules by default.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@creature/content': fileURLToPath(
        new URL('../content/src/index.ts', import.meta.url),
      ),
      '@creature/shared': fileURLToPath(
        new URL('../shared/src/index.ts', import.meta.url),
      ),
    },
  },
});
