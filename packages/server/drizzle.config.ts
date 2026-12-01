/**
 * @module server/drizzle.config
 *
 * Drizzle Kit configuration for the canonical PostgreSQL schema.
 */
import { defineConfig } from 'drizzle-kit';

/** PostgreSQL Drizzle Kit configuration exported as a named export. */
export const drizzleConfig = defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './src/db/migrations/pg',
  strict: true,
  verbose: true,
});

// drizzle-kit CLI requires a default export on config files.
export { drizzleConfig as default };
