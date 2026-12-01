/**
 * @module state/types
 *
 * Core Zod schemas and inferred TypeScript types for the serializable GameState.
 * Includes player state, party, storage boxes, quest progress, Pokédex status,
 * world clock, story flags, and state-level error types.
 *
 * @assumption All state is 100% JSON-serializable. Box storage defaults to 12 boxes
 * with 30 slots each (360 total capacity). Player party is strictly 0 to 6 members.
 */
import { z } from 'zod';
import {
  SpeciesIdSchema,
  ItemIdSchema,
  MapIdSchema,
  QuestIdSchema,
} from '../types/primitives.js';
import { DirectionSchema } from '../world/types.js';
import { CreatureInstanceSchema } from '../schemas/creatureInstance.js';

// ── Inventory Schema ──────────────────────────────────────────────────────────

/** A single inventory slot storing item and quantity. */
export const InventorySlotSchema = z.object({
  itemId: ItemIdSchema,
  qty: z.number().int().min(1),
}).readonly();

/** Player inventory record with pockets and money. */
export const InventorySchema = z.object({
  pockets: z.object({
    key: z.array(InventorySlotSchema).readonly(),
    battle: z.array(InventorySlotSchema).readonly(),
    catching: z.array(InventorySlotSchema).readonly(),
    medicine: z.array(InventorySlotSchema).readonly(),
    misc: z.array(InventorySlotSchema).readonly(),
    tm: z.array(InventorySlotSchema).readonly(),
  }).readonly(),
  money: z.number().int().min(0),
  schemaVersion: z.literal(1),
}).readonly();

// ── Player Appearance & Position ──────────────────────────────────────────────

/** Customization attributes for player character rendering. */
export const PlayerAppearanceSchema = z.object({
  spriteKey: z.string().min(1),
  skinTone: z.string().optional(),
  hairColor: z.string().optional(),
  shirtColor: z.string().optional(),
}).readonly();
export type PlayerAppearance = z.infer<typeof PlayerAppearanceSchema>;

/** Player overworld location and facing direction. */
export const PlayerPositionSchema = z.object({
  mapId: MapIdSchema,
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  facing: DirectionSchema,
}).readonly();
export type PlayerPosition = z.infer<typeof PlayerPositionSchema>;

/** Player state record. */
export const PlayerStateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(16),
  appearance: PlayerAppearanceSchema,
  position: PlayerPositionSchema,
  money: z.number().int().min(0),
  playTimeSec: z.number().int().min(0),
  badges: z.array(z.string()).readonly(),
}).readonly();
export type PlayerState = z.infer<typeof PlayerStateSchema>;

// ── Party & Storage ───────────────────────────────────────────────────────────

/** Party of active creatures (0 to 6 members). */
export const PartySchema = z.array(CreatureInstanceSchema).max(6).readonly();
export type Party = z.infer<typeof PartySchema>;

/** A single storage box containing up to 30 slots (each holding a creature or null). */
export const StorageBoxSchema = z.object({
  name: z.string().min(1).max(20),
  slots: z.array(CreatureInstanceSchema.nullable()).length(30),
}).readonly();
export type StorageBox = z.infer<typeof StorageBoxSchema>;

/** PC storage holding an array of boxes. */
export const StorageStateSchema = z.object({
  boxes: z.array(StorageBoxSchema).readonly(),
}).readonly();
export type StorageState = z.infer<typeof StorageStateSchema>;

// ── Story Flags ───────────────────────────────────────────────────────────────

/** Story or quest progress flag value. */
export const FlagValueSchema = z.union([z.boolean(), z.number(), z.string()]);
export type FlagValue = z.infer<typeof FlagValueSchema>;

/** Story and progression flags dictionary. */
export const FlagsRecordSchema = z.record(z.string(), FlagValueSchema);
export type FlagsRecord = z.infer<typeof FlagsRecordSchema>;

// ── Quests ────────────────────────────────────────────────────────────────────

/** Quest lifecycle status. */
export const QuestStatusSchema = z.enum(['inactive', 'active', 'completed', 'failed']);
export type QuestStatus = z.infer<typeof QuestStatusSchema>;

/** Quest progress tracker. */
export const QuestProgressSchema = z.object({
  status: QuestStatusSchema,
  objectiveProgress: z.record(z.string(), z.number().int()),
}).readonly();
export type QuestProgress = z.infer<typeof QuestProgressSchema>;

// ── Pokédex ───────────────────────────────────────────────────────────────────

/** Pokédex registration status for a species. */
export const DexStatusSchema = z.enum(['seen', 'caught']);
export type DexStatus = z.infer<typeof DexStatusSchema>;

/** Dex records indexed by SpeciesId. */
export const DexRecordSchema = z.record(SpeciesIdSchema, DexStatusSchema);
export type DexRecord = z.infer<typeof DexRecordSchema>;

// ── World Clock ───────────────────────────────────────────────────────────────

/** In-game world clock state tracking elapsed days and minute of current day (0..1439). */
export const WorldClockSchema = z.object({
  dayCount: z.number().int().min(0),
  minuteOfDay: z.number().int().min(0).max(1439),
  subMinuteMs: z.number().min(0).optional(),
}).readonly();
export type WorldClock = z.infer<typeof WorldClockSchema>;

// ── Meta ──────────────────────────────────────────────────────────────────────

/** Metadata tracking save creation and update timestamps. */
export const GameMetaSchema = z.object({
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  version: z.string(),
}).readonly();
export type GameMeta = z.infer<typeof GameMetaSchema>;

// ── Full GameState ────────────────────────────────────────────────────────────

/** Complete runtime game state schema. */
export const GameStateSchema = z.object({
  player: PlayerStateSchema,
  party: PartySchema,
  storage: StorageStateSchema,
  inventory: InventorySchema,
  flags: FlagsRecordSchema,
  quests: z.record(QuestIdSchema, QuestProgressSchema),
  dex: DexRecordSchema,
  worldClock: WorldClockSchema,
  rngState: z.number().int(),
  meta: GameMetaSchema,
  schemaVersion: z.literal(1),
}).readonly();
export type GameState = z.infer<typeof GameStateSchema>;

// ── State Errors ──────────────────────────────────────────────────────────────

/** Typed errors returned by state update operations. */
export type StateError =
  | { readonly code: 'ERR_FLAG_NOT_FOUND'; readonly flag: string }
  | { readonly code: 'ERR_PARTY_FULL'; readonly message: string }
  | { readonly code: 'ERR_PARTY_EMPTY'; readonly message: string }
  | { readonly code: 'ERR_INVALID_PARTY_INDEX'; readonly index: number }
  | { readonly code: 'ERR_INVALID_BOX_INDEX'; readonly boxIndex: number }
  | { readonly code: 'ERR_INVALID_SLOT_INDEX'; readonly slotIndex: number }
  | { readonly code: 'ERR_BOX_SLOT_OCCUPIED'; readonly boxIndex: number; readonly slotIndex: number }
  | { readonly code: 'ERR_BOX_SLOT_EMPTY'; readonly boxIndex: number; readonly slotIndex: number }
  | { readonly code: 'ERR_STORAGE_FULL'; readonly message: string }
  | { readonly code: 'ERR_INVALID_STATE'; readonly message: string };
