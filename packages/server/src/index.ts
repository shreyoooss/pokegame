/**
 * @module server/index
 *
 * Authoritative Creature RPG server entrypoint.
 * Initializes configuration, database connection, runs Drizzle migrations,
 * and starts the Fastify HTTP API.
 */
import { pathToFileURL } from 'node:url';
import { VERSION } from '@creature/shared';
import { loadConfig } from './config.js';
import { createDatabase } from './db/connection.js';
import { buildHttpApp } from './http/app.js';
import { loadServerContent } from './content.js';

export { loadConfig, type ServerConfig, type DatabaseConfig, type AuthConfig } from './config.js';
export {
  loadServerContent,
  resolveDefaultBundlePath,
  type LoadedServerContent,
} from './content.js';
export {
  createDatabase,
  isUniqueConstraintError,
  type DbConnection,
  type DbSession,
} from './db/connection.js';
export * from './db/schema.js';
export * from './db/schema.sqlite.js';
export * from './repositories/errors.js';
export * from './repositories/characterRepository.js';
export * from './services/accountService.js';
export * from './http/rateLimiter.js';
export * from './http/app.js';

/**
 * Boots the server, executes pending DB migrations, and binds the HTTP listener.
 */
export async function startServer(): Promise<void> {
  const config = loadConfig();
  const content = loadServerContent();
  const db = createDatabase(config.db);
  await db.migrate();

  const app = buildHttpApp({ db, authConfig: config.auth });
  await app.listen({ port: config.port, host: config.host });

  console.log(
    `[creature-rpg] Server OK (shared v${VERSION}, driver=${config.db.driver}, content=${content.hash.slice(0, 12)})`,
  );
  console.log(`Listening on http://${config.host}:${config.port}`);
}

const isEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  void startServer();
}
