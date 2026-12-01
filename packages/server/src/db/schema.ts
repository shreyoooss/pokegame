/**
 * @module server/db/schema
 *
 * Canonical Drizzle ORM PostgreSQL schema defining all persistence tables,
 * foreign keys, unique constraints, and indexes.
 *
 * @assumption `characters` stores `rng_state`, `box_names`, and `meta_version`
 * alongside the prompt-specified columns so a full shared `GameState` can be
 * round-tripped losslessly through PostgreSQL and SQLite.
 */
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
  primaryKey,
} from 'drizzle-orm/pg-core';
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

// ── Enums ─────────────────────────────────────────────────────────────────────

/** Creature storage location enum in PostgreSQL. */
export const creatureLocationEnum = pgEnum('creature_location', [
  'party',
  'box',
  'daycare',
  'trade_escrow',
]);

// ── 1. accounts ───────────────────────────────────────────────────────────────

/** Registered player accounts table. */
export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey(),
    username: text('username').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true, mode: 'date' }),
    isBanned: boolean('is_banned').notNull().default(false),
  },
  (table) => [
    uniqueIndex('accounts_username_uq').on(table.username),
    uniqueIndex('accounts_email_uq').on(table.email),
  ],
);

// ── 2. characters ─────────────────────────────────────────────────────────────

/** Character saves linked to an account. */
export const characters = pgTable(
  'characters',
  {
    id: uuid('id').primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    appearance: jsonb('appearance').$type<PlayerAppearance>().notNull(),
    mapId: text('map_id').notNull(),
    posX: integer('pos_x').notNull(),
    posY: integer('pos_y').notNull(),
    facing: text('facing').$type<Direction>().notNull(),
    money: integer('money').notNull().default(0),
    playTimeSec: integer('play_time_sec').notNull().default(0),
    badges: jsonb('badges').$type<string[]>().notNull(),
    flags: jsonb('flags').$type<FlagsRecord>().notNull(),
    dex: jsonb('dex').$type<DexRecord>().notNull(),
    worldClock: jsonb('world_clock').$type<WorldClock>().notNull(),
    rngState: integer('rng_state').notNull().default(1),
    boxNames: jsonb('box_names').$type<string[]>().notNull(),
    metaVersion: text('meta_version').notNull().default('0.1.0'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('characters_name_uq').on(table.name),
    index('characters_account_id_idx').on(table.accountId),
  ],
);

// ── 3. creatures ──────────────────────────────────────────────────────────────

/** Owned creature instances across party, PC boxes, daycare, and trade escrow. */
export const creatures = pgTable(
  'creatures',
  {
    uid: uuid('uid').primaryKey(),
    ownerCharacterId: uuid('owner_character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    location: creatureLocationEnum('location').notNull(),
    partySlot: integer('party_slot'),
    boxIndex: integer('box_index'),
    boxSlot: integer('box_slot'),
    data: jsonb('data').$type<CreatureInstance>().notNull(),
    speciesId: text('species_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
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

/** Character bag inventory rows. */
export const inventoryItems = pgTable(
  'inventory_items',
  {
    characterId: uuid('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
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

/** Per-character quest progression records. */
export const quests = pgTable(
  'quests',
  {
    characterId: uuid('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    questId: text('quest_id').notNull(),
    status: text('status').$type<QuestStatus>().notNull(),
    progress: jsonb('progress').$type<Record<string, number>>().notNull(),
  },
  (table) => [
    primaryKey({ name: 'quests_pk', columns: [table.characterId, table.questId] }),
    index('quests_character_idx').on(table.characterId),
  ],
);

// ── 6. audit_log ──────────────────────────────────────────────────────────────

/** Economy, trade, and security audit log records. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey(),
    characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('audit_log_character_idx').on(table.characterId),
    index('audit_log_created_at_idx').on(table.createdAt),
  ],
);
