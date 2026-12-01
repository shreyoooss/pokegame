/**
 * @module primitives
 *
 * Core branded ID types, enum unions, and primitive game constants used across
 * all @creature packages.
 *
 * @assumption Branded IDs use Zod's `.brand<B>()` with a `^[a-z0-9_]+$`
 * regex to enforce snake_case content keys that are safe as JSON object keys,
 * file-system paths, and database primary keys.
 */
import { z } from 'zod';

// ── ID regex ──────────────────────────────────────────────────────────────────

/** Regex applied to all branded string IDs: lowercase letters, digits, underscores. */
export const ID_REGEX = /^[a-z0-9_]+$/;

// ── Branded ID schemas ────────────────────────────────────────────────────────

/** Zod schema for a branded Species identifier. */
export const SpeciesIdSchema = z.string().regex(ID_REGEX).brand<'SpeciesId'>();
/** A branded Species identifier (e.g. `'bulbasaur'`). */
export type SpeciesId = z.infer<typeof SpeciesIdSchema>;

/** Zod schema for a branded Move identifier. */
export const MoveIdSchema = z.string().regex(ID_REGEX).brand<'MoveId'>();
/** A branded Move identifier (e.g. `'flamethrower'`). */
export type MoveId = z.infer<typeof MoveIdSchema>;

/** Zod schema for a branded Ability identifier. */
export const AbilityIdSchema = z.string().regex(ID_REGEX).brand<'AbilityId'>();
/** A branded Ability identifier (e.g. `'blaze'`). */
export type AbilityId = z.infer<typeof AbilityIdSchema>;

/** Zod schema for a branded Item identifier. */
export const ItemIdSchema = z.string().regex(ID_REGEX).brand<'ItemId'>();
/** A branded Item identifier (e.g. `'oran_berry'`). */
export type ItemId = z.infer<typeof ItemIdSchema>;

/** Zod schema for a branded Map identifier. */
export const MapIdSchema = z.string().regex(ID_REGEX).brand<'MapId'>();
/** A branded Map identifier. */
export type MapId = z.infer<typeof MapIdSchema>;

/** Zod schema for a branded Zone identifier. */
export const ZoneIdSchema = z.string().regex(ID_REGEX).brand<'ZoneId'>();
/** A branded Zone identifier. */
export type ZoneId = z.infer<typeof ZoneIdSchema>;

/** Zod schema for a branded Quest identifier. */
export const QuestIdSchema = z.string().regex(ID_REGEX).brand<'QuestId'>();
/** A branded Quest identifier. */
export type QuestId = z.infer<typeof QuestIdSchema>;

/** Zod schema for a branded Dialogue identifier. */
export const DialogueIdSchema = z.string().regex(ID_REGEX).brand<'DialogueId'>();
/** A branded Dialogue identifier. */
export type DialogueId = z.infer<typeof DialogueIdSchema>;

/** Zod schema for a branded NPC identifier. */
export const NpcIdSchema = z.string().regex(ID_REGEX).brand<'NpcId'>();
/** A branded NPC identifier. */
export type NpcId = z.infer<typeof NpcIdSchema>;

/** Zod schema for a branded Nature identifier. */
export const NatureIdSchema = z.string().regex(ID_REGEX).brand<'NatureId'>();
/** A branded Nature identifier (e.g. `'adamant'`). */
export type NatureId = z.infer<typeof NatureIdSchema>;

// ── StatKey ───────────────────────────────────────────────────────────────────

/** Zod schema for the six base stats of every creature. */
export const StatKeySchema = z.enum(['hp', 'atk', 'def', 'spa', 'spd', 'spe']);
/** The six base stats of every creature. */
export type StatKey = z.infer<typeof StatKeySchema>;

// ── BattleStatKey ─────────────────────────────────────────────────────────────

/**
 * Zod schema for stats that can be modified during battle.
 * Excludes `hp` (which cannot have its stage changed), adds `acc` and `eva`.
 */
export const BattleStatKeySchema = z.enum([
  'atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva',
]);
/** Stats that can receive stage changes during battle. */
export type BattleStatKey = z.infer<typeof BattleStatKeySchema>;

// ── NatureStat ────────────────────────────────────────────────────────────────

/**
 * Zod schema for the five stats that natures can boost or penalise.
 * A strict subset of {@link StatKey} that excludes `hp`, `acc`, and `eva`.
 */
export const NatureStatSchema = z.enum(['atk', 'def', 'spa', 'spd', 'spe']);
/** The five stats affected by natures. */
export type NatureStat = z.infer<typeof NatureStatSchema>;

// ── CreatureType ──────────────────────────────────────────────────────────────

/** Zod schema for the 18 elemental types. */
export const CreatureTypeSchema = z.enum([
  'normal', 'fire', 'water', 'grass', 'electric', 'ice',
  'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug',
  'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
]);
/** One of the 18 elemental types. */
export type CreatureType = z.infer<typeof CreatureTypeSchema>;

// ── StatusCondition ───────────────────────────────────────────────────────────

/** Zod schema for the six non-volatile status conditions. */
export const StatusConditionSchema = z.enum([
  'burn', 'poison', 'toxic', 'paralysis', 'sleep', 'freeze',
]);
/** A non-volatile status condition (persists until cured or the creature faints). */
export type StatusCondition = z.infer<typeof StatusConditionSchema>;

// ── VolatileStatus ────────────────────────────────────────────────────────────

/** Zod schema for volatile status conditions (cleared on switch-out). */
export const VolatileStatusSchema = z.enum([
  'confusion', 'flinch', 'leech_seed', 'taunt',
]);
/** A volatile status condition cleared on switch-out. */
export type VolatileStatus = z.infer<typeof VolatileStatusSchema>;

// ── GrowthRate ────────────────────────────────────────────────────────────────

/** Zod schema for a creature's experience growth rate. */
export const GrowthRateSchema = z.enum([
  'erratic', 'fast', 'medium_fast', 'medium_slow', 'slow', 'fluctuating',
]);
/** Experience growth rate determining how quickly a creature gains levels. */
export type GrowthRate = z.infer<typeof GrowthRateSchema>;
