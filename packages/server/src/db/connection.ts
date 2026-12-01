/**
 * @module server/db/connection
 *
 * Unified database connection manager supporting PostgreSQL (`pg`) for production
 * and SQLite (`better-sqlite3`) for local development and in-memory testing.
 *
 * @assumption SQLite transactions are serialized through an internal async FIFO
 * queue with explicit `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` statements because
 * `better-sqlite3` rejects async callbacks inside its native `.transaction()` wrapper.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import Database from 'better-sqlite3';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import {
  drizzle as drizzleSqlite,
  type BetterSQLite3Database,
} from 'drizzle-orm/better-sqlite3';
import { migrate as migrateSqlite } from 'drizzle-orm/better-sqlite3/migrator';
import { and, eq, inArray, or } from 'drizzle-orm';
import type { DatabaseConfig, DbDriver } from '../config.js';
import * as pgSchema from './schema.js';
import * as sqliteSchema from './schema.sqlite.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ── Row Type Aliases ──────────────────────────────────────────────────────────

export type AccountRow = typeof pgSchema.accounts.$inferSelect;
export type NewAccountRow = typeof pgSchema.accounts.$inferInsert;

export type CharacterRow = typeof pgSchema.characters.$inferSelect;
export type NewCharacterRow = typeof pgSchema.characters.$inferInsert;

export type CreatureRow = typeof pgSchema.creatures.$inferSelect;
export type NewCreatureRow = typeof pgSchema.creatures.$inferInsert;

export type InventoryItemRow = typeof pgSchema.inventoryItems.$inferSelect;
export type NewInventoryItemRow = typeof pgSchema.inventoryItems.$inferInsert;

export type QuestRow = typeof pgSchema.quests.$inferSelect;
export type NewQuestRow = typeof pgSchema.quests.$inferInsert;

export type AuditLogRow = typeof pgSchema.auditLog.$inferSelect;
export type NewAuditLogRow = typeof pgSchema.auditLog.$inferInsert;

export type CreatureLocationValue = CreatureRow['location'];

// ── Error Classification ──────────────────────────────────────────────────────

/** Extracts a driver error code if present on a thrown database error. */
export function getDbErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/** Returns true if an error represents a unique index / constraint violation. */
export function isUniqueConstraintError(error: unknown): boolean {
  const code = getDbErrorCode(error);
  return code === '23505' || code === 'SQLITE_CONSTRAINT_UNIQUE' || code === 'SQLITE_CONSTRAINT_PRIMARYKEY';
}

// ── DbSession Contract ────────────────────────────────────────────────────────

/** Dialect-independent data-access session bound to a connection or transaction. */
export interface DbSession {
  // Accounts
  findAccountById(id: string): Promise<AccountRow | undefined>;
  findAccountByUsername(username: string): Promise<AccountRow | undefined>;
  findAccountByEmail(email: string): Promise<AccountRow | undefined>;
  findAccountByUsernameOrEmail(identifier: string): Promise<AccountRow | undefined>;
  insertAccount(row: NewAccountRow): Promise<void>;
  updateAccountLastLogin(id: string, lastLoginAt: Date): Promise<void>;

  // Characters
  findCharacterById(id: string): Promise<CharacterRow | undefined>;
  findCharacterByName(name: string): Promise<CharacterRow | undefined>;
  listCharactersByAccountId(accountId: string): Promise<readonly CharacterRow[]>;
  insertCharacter(row: NewCharacterRow): Promise<void>;
  updateCharacterIfVersionMatches(
    id: string,
    expectedUpdatedAt: Date,
    patch: Partial<Omit<NewCharacterRow, 'id' | 'accountId' | 'createdAt'>>,
  ): Promise<boolean>;

  // Creatures
  listCreaturesByOwner(
    characterId: string,
    locations?: readonly CreatureLocationValue[],
  ): Promise<readonly CreatureRow[]>;
  insertCreatures(rows: readonly NewCreatureRow[]): Promise<void>;
  deleteCreaturesByUids(uids: readonly string[]): Promise<void>;
  clearCreatureSlotsByUids(uids: readonly string[], updatedAt: Date): Promise<void>;
  updateCreature(
    uid: string,
    patch: Partial<Omit<NewCreatureRow, 'uid' | 'ownerCharacterId' | 'createdAt'>>,
  ): Promise<void>;

  // Inventory items
  listInventoryItems(characterId: string): Promise<readonly InventoryItemRow[]>;
  insertInventoryItems(rows: readonly NewInventoryItemRow[]): Promise<void>;
  updateInventoryItem(
    characterId: string,
    itemId: string,
    pocket: InventoryItemRow['pocket'],
    qty: number,
  ): Promise<void>;
  deleteInventoryItems(characterId: string, itemIds: readonly string[]): Promise<void>;

  // Quests
  listQuests(characterId: string): Promise<readonly QuestRow[]>;
  insertQuests(rows: readonly NewQuestRow[]): Promise<void>;
  updateQuest(
    characterId: string,
    questId: string,
    status: QuestRow['status'],
    progress: Record<string, number>,
  ): Promise<void>;
  deleteQuests(characterId: string, questIds: readonly string[]): Promise<void>;

  // Audit log
  insertAuditLog(row: NewAuditLogRow): Promise<void>;
  listAuditLogsByCharacter(characterId: string): Promise<readonly AuditLogRow[]>;
}

/** Top-level managed database connection. */
export interface DbConnection {
  readonly driver: DbDriver;
  readonly session: DbSession;
  /** Runs Drizzle Kit SQL migrations for the configured driver. */
  migrate(): Promise<void>;
  /** Executes an operation atomically inside a transaction. */
  withTransaction<T>(fn: (tx: DbSession) => Promise<T>): Promise<T>;
  /** Releases underlying connection pools / handles. */
  close(): Promise<void>;
}

// ── PostgreSQL Session Builder ────────────────────────────────────────────────

type PgRunner = Pick<
  NodePgDatabase<typeof pgSchema>,
  'select' | 'insert' | 'update' | 'delete'
>;

function createPgSession(db: PgRunner): DbSession {
  const { accounts, characters, creatures, inventoryItems, quests, auditLog } = pgSchema;

  return {
    async findAccountById(id) {
      const rows = await db.select().from(accounts).where(eq(accounts.id, id));
      return rows[0];
    },
    async findAccountByUsername(username) {
      const rows = await db.select().from(accounts).where(eq(accounts.username, username));
      return rows[0];
    },
    async findAccountByEmail(email) {
      const rows = await db.select().from(accounts).where(eq(accounts.email, email));
      return rows[0];
    },
    async findAccountByUsernameOrEmail(identifier) {
      const rows = await db
        .select()
        .from(accounts)
        .where(or(eq(accounts.username, identifier), eq(accounts.email, identifier)));
      return rows[0];
    },
    async insertAccount(row) {
      await db.insert(accounts).values(row);
    },
    async updateAccountLastLogin(id, lastLoginAt) {
      await db.update(accounts).set({ lastLoginAt }).where(eq(accounts.id, id));
    },

    async findCharacterById(id) {
      const rows = await db.select().from(characters).where(eq(characters.id, id));
      return rows[0];
    },
    async findCharacterByName(name) {
      const rows = await db.select().from(characters).where(eq(characters.name, name));
      return rows[0];
    },
    async listCharactersByAccountId(accountId) {
      return db.select().from(characters).where(eq(characters.accountId, accountId));
    },
    async insertCharacter(row) {
      await db.insert(characters).values(row);
    },
    async updateCharacterIfVersionMatches(id, expectedUpdatedAt, patch) {
      const updated = await db
        .update(characters)
        .set(patch)
        .where(and(eq(characters.id, id), eq(characters.updatedAt, expectedUpdatedAt)))
        .returning({ id: characters.id });
      return updated.length > 0;
    },

    async listCreaturesByOwner(characterId, locations) {
      if (locations && locations.length > 0) {
        return db
          .select()
          .from(creatures)
          .where(
            and(
              eq(creatures.ownerCharacterId, characterId),
              inArray(creatures.location, [...locations]),
            ),
          );
      }
      return db.select().from(creatures).where(eq(creatures.ownerCharacterId, characterId));
    },
    async insertCreatures(rows) {
      if (rows.length === 0) return;
      await db.insert(creatures).values([...rows]);
    },
    async deleteCreaturesByUids(uids) {
      if (uids.length === 0) return;
      await db.delete(creatures).where(inArray(creatures.uid, [...uids]));
    },
    async clearCreatureSlotsByUids(uids, updatedAt) {
      if (uids.length === 0) return;
      await db
        .update(creatures)
        .set({ partySlot: null, boxIndex: null, boxSlot: null, updatedAt })
        .where(inArray(creatures.uid, [...uids]));
    },
    async updateCreature(uid, patch) {
      await db.update(creatures).set(patch).where(eq(creatures.uid, uid));
    },

    async listInventoryItems(characterId) {
      return db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.characterId, characterId));
    },
    async insertInventoryItems(rows) {
      if (rows.length === 0) return;
      await db.insert(inventoryItems).values([...rows]);
    },
    async updateInventoryItem(characterId, itemId, pocket, qty) {
      await db
        .update(inventoryItems)
        .set({ pocket, qty })
        .where(
          and(eq(inventoryItems.characterId, characterId), eq(inventoryItems.itemId, itemId)),
        );
    },
    async deleteInventoryItems(characterId, itemIds) {
      if (itemIds.length === 0) return;
      await db
        .delete(inventoryItems)
        .where(
          and(
            eq(inventoryItems.characterId, characterId),
            inArray(inventoryItems.itemId, [...itemIds]),
          ),
        );
    },

    async listQuests(characterId) {
      return db.select().from(quests).where(eq(quests.characterId, characterId));
    },
    async insertQuests(rows) {
      if (rows.length === 0) return;
      await db.insert(quests).values([...rows]);
    },
    async updateQuest(characterId, questId, status, progress) {
      await db
        .update(quests)
        .set({ status, progress })
        .where(and(eq(quests.characterId, characterId), eq(quests.questId, questId)));
    },
    async deleteQuests(characterId, questIds) {
      if (questIds.length === 0) return;
      await db
        .delete(quests)
        .where(and(eq(quests.characterId, characterId), inArray(quests.questId, [...questIds])));
    },

    async insertAuditLog(row) {
      await db.insert(auditLog).values(row);
    },
    async listAuditLogsByCharacter(characterId) {
      return db.select().from(auditLog).where(eq(auditLog.characterId, characterId));
    },
  };
}

// ── SQLite Session Builder ────────────────────────────────────────────────────

function createSqliteSession(db: BetterSQLite3Database<typeof sqliteSchema>): DbSession {
  const {
    sqliteAccounts: accounts,
    sqliteCharacters: characters,
    sqliteCreatures: creatures,
    sqliteInventoryItems: inventoryItems,
    sqliteQuests: quests,
    sqliteAuditLog: auditLog,
  } = sqliteSchema;

  return {
    async findAccountById(id) {
      const rows = await db.select().from(accounts).where(eq(accounts.id, id));
      return rows[0];
    },
    async findAccountByUsername(username) {
      const rows = await db.select().from(accounts).where(eq(accounts.username, username));
      return rows[0];
    },
    async findAccountByEmail(email) {
      const rows = await db.select().from(accounts).where(eq(accounts.email, email));
      return rows[0];
    },
    async findAccountByUsernameOrEmail(identifier) {
      const rows = await db
        .select()
        .from(accounts)
        .where(or(eq(accounts.username, identifier), eq(accounts.email, identifier)));
      return rows[0];
    },
    async insertAccount(row) {
      await db.insert(accounts).values(row);
    },
    async updateAccountLastLogin(id, lastLoginAt) {
      await db.update(accounts).set({ lastLoginAt }).where(eq(accounts.id, id));
    },

    async findCharacterById(id) {
      const rows = await db.select().from(characters).where(eq(characters.id, id));
      return rows[0];
    },
    async findCharacterByName(name) {
      const rows = await db.select().from(characters).where(eq(characters.name, name));
      return rows[0];
    },
    async listCharactersByAccountId(accountId) {
      return db.select().from(characters).where(eq(characters.accountId, accountId));
    },
    async insertCharacter(row) {
      await db.insert(characters).values(row);
    },
    async updateCharacterIfVersionMatches(id, expectedUpdatedAt, patch) {
      const updated = await db
        .update(characters)
        .set(patch)
        .where(and(eq(characters.id, id), eq(characters.updatedAt, expectedUpdatedAt)))
        .returning({ id: characters.id });
      return updated.length > 0;
    },

    async listCreaturesByOwner(characterId, locations) {
      if (locations && locations.length > 0) {
        return db
          .select()
          .from(creatures)
          .where(
            and(
              eq(creatures.ownerCharacterId, characterId),
              inArray(creatures.location, [...locations]),
            ),
          );
      }
      return db.select().from(creatures).where(eq(creatures.ownerCharacterId, characterId));
    },
    async insertCreatures(rows) {
      if (rows.length === 0) return;
      await db.insert(creatures).values([...rows]);
    },
    async deleteCreaturesByUids(uids) {
      if (uids.length === 0) return;
      await db.delete(creatures).where(inArray(creatures.uid, [...uids]));
    },
    async clearCreatureSlotsByUids(uids, updatedAt) {
      if (uids.length === 0) return;
      await db
        .update(creatures)
        .set({ partySlot: null, boxIndex: null, boxSlot: null, updatedAt })
        .where(inArray(creatures.uid, [...uids]));
    },
    async updateCreature(uid, patch) {
      await db.update(creatures).set(patch).where(eq(creatures.uid, uid));
    },

    async listInventoryItems(characterId) {
      return db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.characterId, characterId));
    },
    async insertInventoryItems(rows) {
      if (rows.length === 0) return;
      await db.insert(inventoryItems).values([...rows]);
    },
    async updateInventoryItem(characterId, itemId, pocket, qty) {
      await db
        .update(inventoryItems)
        .set({ pocket, qty })
        .where(
          and(eq(inventoryItems.characterId, characterId), eq(inventoryItems.itemId, itemId)),
        );
    },
    async deleteInventoryItems(characterId, itemIds) {
      if (itemIds.length === 0) return;
      await db
        .delete(inventoryItems)
        .where(
          and(
            eq(inventoryItems.characterId, characterId),
            inArray(inventoryItems.itemId, [...itemIds]),
          ),
        );
    },

    async listQuests(characterId) {
      return db.select().from(quests).where(eq(quests.characterId, characterId));
    },
    async insertQuests(rows) {
      if (rows.length === 0) return;
      await db.insert(quests).values([...rows]);
    },
    async updateQuest(characterId, questId, status, progress) {
      await db
        .update(quests)
        .set({ status, progress })
        .where(and(eq(quests.characterId, characterId), eq(quests.questId, questId)));
    },
    async deleteQuests(characterId, questIds) {
      if (questIds.length === 0) return;
      await db
        .delete(quests)
        .where(and(eq(quests.characterId, characterId), inArray(quests.questId, [...questIds])));
    },

    async insertAuditLog(row) {
      await db.insert(auditLog).values(row);
    },
    async listAuditLogsByCharacter(characterId) {
      return db.select().from(auditLog).where(eq(auditLog.characterId, characterId));
    },
  };
}

// ── Connection Factory ────────────────────────────────────────────────────────

/**
 * Creates a configured Drizzle {@link DbConnection} for either PostgreSQL or SQLite.
 *
 * @param config - Database configuration specifying driver and connection URI/path.
 */
export function createDatabase(config: DatabaseConfig): DbConnection {
  if (config.driver === 'postgres') {
    const pool = new Pool({ connectionString: config.postgresUrl });
    const pgDb = drizzlePg(pool, { schema: pgSchema });
    const session = createPgSession(pgDb);

    return {
      driver: 'postgres',
      session,
      async migrate() {
        const migrationsFolder = path.resolve(__dirname, 'migrations', 'pg');
        await migratePg(pgDb, { migrationsFolder });
      },
      async withTransaction<T>(fn: (tx: DbSession) => Promise<T>): Promise<T> {
        return pgDb.transaction(async (pgTx) => fn(createPgSession(pgTx)));
      },
      async close() {
        await pool.end();
      },
    };
  }

  // Ensure directory exists for file-backed SQLite databases
  if (config.sqlitePath !== ':memory:') {
    const dir = path.dirname(path.resolve(config.sqlitePath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const sqliteClient = new Database(config.sqlitePath);
  sqliteClient.pragma('foreign_keys = ON');
  if (config.sqlitePath !== ':memory:') {
    sqliteClient.pragma('journal_mode = WAL');
  }

  const sqliteDb = drizzleSqlite(sqliteClient, { schema: sqliteSchema });
  const session = createSqliteSession(sqliteDb);

  // FIFO mutex ensures async transactions never overlap on a single SQLite handle
  let txQueue: Promise<void> = Promise.resolve();

  return {
    driver: 'sqlite',
    session,
    async migrate() {
      const migrationsFolder = path.resolve(__dirname, 'migrations', 'sqlite');
      migrateSqlite(sqliteDb, { migrationsFolder });
    },
    async withTransaction<T>(fn: (tx: DbSession) => Promise<T>): Promise<T> {
      const runTx = async (): Promise<T> => {
        sqliteClient.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(session);
          sqliteClient.exec('COMMIT');
          return result;
        } catch (error) {
          if (sqliteClient.inTransaction) {
            sqliteClient.exec('ROLLBACK');
          }
          throw error;
        }
      };

      const chained = txQueue.then(runTx, runTx);
      txQueue = chained.then(
        () => undefined,
        () => undefined,
      );
      return chained;
    },
    async close() {
      sqliteClient.close();
    },
  };
}
