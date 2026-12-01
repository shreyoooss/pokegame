/**
 * @module server/config
 *
 * Typed server configuration loaded from environment variables with safe defaults
 * for local development (SQLite driver) and production (PostgreSQL driver).
 *
 * @assumption Local development defaults to SQLite (`DB_DRIVER=sqlite`) using
 * `better-sqlite3` unless `DB_DRIVER=postgres` is explicitly configured.
 */
import { z } from 'zod';

/** Supported database drivers. */
export const DbDriverSchema = z.enum(['postgres', 'sqlite']);
export type DbDriver = z.infer<typeof DbDriverSchema>;

/** Database configuration block. */
export interface DatabaseConfig {
  readonly driver: DbDriver;
  /** PostgreSQL connection string when `driver === 'postgres'`. */
  readonly postgresUrl: string;
  /** SQLite file path or `:memory:` when `driver === 'sqlite'`. */
  readonly sqlitePath: string;
}

/** Authentication & JWT configuration block. */
export interface AuthConfig {
  readonly jwtAccessSecret: string;
  readonly jwtRefreshSecret: string;
  readonly accessTokenTtlSec: number;
  readonly refreshTokenTtlSec: number;
}

/** Full server configuration object. */
export interface ServerConfig {
  readonly port: number;
  readonly host: string;
  readonly db: DatabaseConfig;
  readonly auth: AuthConfig;
}

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('127.0.0.1'),
  DB_DRIVER: DbDriverSchema.default('sqlite'),
  DATABASE_URL: z.string().default('postgres://postgres:postgres@localhost:5432/creature_rpg'),
  SQLITE_PATH: z.string().default('./data/creature-rpg.sqlite'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev_access_secret_change_in_production_32ch'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev_refresh_secret_change_in_production_32ch'),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().min(60).default(15 * 60),
  JWT_REFRESH_TTL_SEC: z.coerce.number().int().min(300).default(7 * 24 * 60 * 60),
});

/**
 * Loads and validates {@link ServerConfig} from an environment record.
 *
 * @param env - Environment key-value map (defaults to `process.env`).
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const parsed = EnvSchema.parse(env);
  return {
    port: parsed.PORT,
    host: parsed.HOST,
    db: {
      driver: parsed.DB_DRIVER,
      postgresUrl: parsed.DATABASE_URL,
      sqlitePath: parsed.SQLITE_PATH,
    },
    auth: {
      jwtAccessSecret: parsed.JWT_ACCESS_SECRET,
      jwtRefreshSecret: parsed.JWT_REFRESH_SECRET,
      accessTokenTtlSec: parsed.JWT_ACCESS_TTL_SEC,
      refreshTokenTtlSec: parsed.JWT_REFRESH_TTL_SEC,
    },
  };
}
