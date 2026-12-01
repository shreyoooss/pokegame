/**
 * @module server/db/schema.sqlite
 *
 * Mirror SQLite Drizzle schema matching the PostgreSQL schema in `schema.ts`
 * for local development (`better-sqlite3`) and in-memory integration tests.
 *
 * @assumption JSONB fields use SQLite TEXT `{ mode: 'json' }` and timestamps use
 * INTEGER `{ mode: 'timestamp_ms' }` to preserve millisecond precision for
 * optimistic concurrency checks.
 */
import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  primaryKey,
} from 'drizzle-orm/sqlite-core';
import type {
  PlayerAppearance,
  FlagsRecord,
  DexRecord,
  WorldClock,
  CreatureInstance,
  QuestStatus,
} from '@creature/shared';
import type { Pocket } from '@creature/shared';
import type { Direction } from '@creature/shared';

/** Creature storage location union matching PostgreSQL enum. */
export type CreatureLocation = 'party' | 'box' | 'daycare' | 'trade_escrow';

// ── 1. accounts ───────────────────────────────────────────────────────────────

/** Registered player accounts table (SQLite). */
export const sqliteAccounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    username: text('username').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    lastLoginAt: integer('last_login_at', { mode: 'timestamp_ms' }),
    isBanned: integer('is_banned', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    uniqueIndex('accounts_username_uq').on(table.username),
    uniqueIndex('accounts_email_uq').on(table.email),
  ],
);

// ── 2. characters ─────────────────────────────────────────────────────────────

/** Character saves linked to an account (SQLite). */
export const sqliteCharacters = sqliteTable(
  'characters',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => sqliteAccounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    appearance: text('appearance', { mode: 'json' }).$type<PlayerAppearance>().notNull(),
    mapId: text('map_id').notNull(),
    posX: integer('pos_x').notNull(),
    posY: integer('pos_y').notNull(),
    facing: text('facing').$type<Direction>().notNull(),
    money: integer('money').notNull().default(0),
    playTimeSec: integer('play_time_sec').notNull().default(0),
    badges: text('badges', { mode: 'json' }).$type<string[]>().notNull(),
    flags: text('flags', { mode: 'json' }).$type<FlagsRecord>().notNull(),
    dex: text('dex', { mode: 'json' }).$type<DexRecord>().notNull(),
    worldClock: text('world_clock', { mode: 'json' }).$type<WorldClock>().notNull(),
    rngState: integer('rng_state').notNull().default(1),
    boxNames: text('box_names', { mode: 'json' }).$type<string[]>().notNull(),
    metaVersion: text('meta_version').notNull().default('0.1.0'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    uniqueIndex('characters_name_uq').on(table.name),
    index('characters_account_id_idx').on(table.accountId),
  ],
);

// ── 3. creatures ──────────────────────────────────────────────────────────────

/** Owned creature instances (SQLite). */
export const sqliteCreatures = sqliteTable(
  'creatures',
  {
    uid: text('uid').primaryKey(),
    ownerCharacterId: text('owner_character_id')
      .notNull()
      .references(() => sqliteCharacters.id, { onDelete: 'cascade' }),
    location: text('location').$type<CreatureLocation>().notNull(),
    partySlot: integer('party_slot'),
    boxIndex: integer('box_index'),
    boxSlot: integer('box_slot'),
    data: text('data', { mode: 'json' }).$type<CreatureInstance>().notNull(),
    speciesId: text('species_id').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('creatures_owner_idx').on(table.ownerCharacterId),
    index('creatures_species_id_idx').on(table.speciesId),
    uniqueIndex('creatures_owner_party_slot_uq').on(table.ownerCharacterId, table.partySlot),
    uniqueIndex('creatures_owner_box_slot_uq').on(
      table.ownerCharacterId,
      table.boxIndex,
      table.boxSlot,
    ),
  ],
);

// ── 4. inventory_items ────────────────────────────────────────────────────────

/** Character bag inventory rows (SQLite). */
export const sqliteInventoryItems = sqliteTable(
  'inventory_items',
  {
    characterId: text('character_id')
      .notNull()
      .references(() => sqliteCharacters.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    pocket: text('pocket').$type<Pocket>().notNull(),
    qty: integer('qty').notNull(),
  },
  (table) => [
    primaryKey({ name: 'inventory_items_pk', columns: [table.characterId, table.itemId] }),
    index('inventory_items_character_idx').on(table.characterId),
  ],
);

// ── 5. quests ─────────────────────────────────────────────────────────────────

/** Per-character quest progression records (SQLite). */
export const sqliteQuests = sqliteTable(
  'quests',
  {
    characterId: text('character_id')
      .notNull()
      .references(() => sqliteCharacters.id, { onDelete: 'cascade' }),
    questId: text('quest_id').notNull(),
    status: text('status').$type<QuestStatus>().notNull(),
    progress: text('progress', { mode: 'json' }).$type<Record<string, number>>().notNull(),
  },
  (table) => [
    primaryKey({ name: 'quests_pk', columns: [table.characterId, table.questId] }),
    index('quests_character_idx').on(table.characterId),
  ],
);

// ── 6. audit_log ──────────────────────────────────────────────────────────────

/** Economy, trade, and security audit log records (SQLite). */
export const sqliteAuditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    characterId: text('character_id').references(() => sqliteCharacters.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('audit_log_character_idx').on(table.characterId),
    index('audit_log_created_at_idx').on(table.createdAt),
  ],
);
