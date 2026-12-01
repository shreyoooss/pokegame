/**
 * @module server/drizzle.sqlite.config
 *
 * Drizzle Kit configuration for the local-dev SQLite schema.
 */
import { defineConfig } from 'drizzle-kit';

/** SQLite Drizzle Kit configuration exported as a named export. */
export const drizzleSqliteConfig = defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.sqlite.ts',
  out: './src/db/migrations/sqlite',
  strict: true,
  verbose: true,
});

export { drizzleSqliteConfig as default };
