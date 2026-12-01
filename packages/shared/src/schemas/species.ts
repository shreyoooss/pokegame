/**
 * @module schemas/species
 *
 * Zod schema and inferred TypeScript types for Species static game data.
 * A Species represents the blueprint for a kind of creature (equivalent to a
 * Pokédex entry), including base stats, type(s), learnset, and evolution chain.
 */
import { z } from 'zod';
import {
  SpeciesIdSchema,
  MoveIdSchema,
  AbilityIdSchema,
  ItemIdSchema,
  CreatureTypeSchema,
  StatKeySchema,
  GrowthRateSchema,
} from '../types/primitives.js';

// ── Base stats ─────────────────────────────────────────────────────────────────

/** Zod schema for the six base stats (each 1–255). */
export const BaseStatsSchema = z.object({
  hp:  z.number().int().min(1).max(255),
  atk: z.number().int().min(1).max(255),
  def: z.number().int().min(1).max(255),
  spa: z.number().int().min(1).max(255),
  spd: z.number().int().min(1).max(255),
  spe: z.number().int().min(1).max(255),
});
export type BaseStats = z.infer<typeof BaseStatsSchema>;

// ── EV yield ──────────────────────────────────────────────────────────────────

/** Zod schema for the EV (Effort Value) yield from defeating this species. */
export const EvYieldSchema = z.object({
  hp:  z.number().int().min(0).max(3).optional(),
  atk: z.number().int().min(0).max(3).optional(),
  def: z.number().int().min(0).max(3).optional(),
  spa: z.number().int().min(0).max(3).optional(),
  spd: z.number().int().min(0).max(3).optional(),
  spe: z.number().int().min(0).max(3).optional(),
});
export type EvYield = z.infer<typeof EvYieldSchema>;

// ── Ability slot ──────────────────────────────────────────────────────────────

/** Zod schema for the three ability slots a species may have. */
export const SpeciesAbilitiesSchema = z.object({
  primary:   AbilityIdSchema,
  secondary: AbilityIdSchema.optional(),
  hidden:    AbilityIdSchema.optional(),
});
export type SpeciesAbilities = z.infer<typeof SpeciesAbilitiesSchema>;

// ── Learnset entry ────────────────────────────────────────────────────────────

/** A single level-up learnset entry. Level 0 means learned on evolution. */
export const LearnsetEntrySchema = z.object({
  /** Level at which the move is learned (0 = on evolution). */
  level:  z.number().int().min(0).max(100),
  moveId: MoveIdSchema,
});
export type LearnsetEntry = z.infer<typeof LearnsetEntrySchema>;

// ── Evolution methods (discriminated union) ───────────────────────────────────

/** Evolves by reaching a minimum level. */
export const LevelEvolutionSchema = z.object({
  kind:  z.literal('level'),
  level: z.number().int().min(2).max(100),
});

/** Evolves when a specific item is used on it. */
export const ItemEvolutionSchema = z.object({
  kind:   z.literal('item'),
  itemId: ItemIdSchema,
});

/** Evolves when friendship reaches a minimum value, optionally at a time of day. */
export const FriendshipEvolutionSchema = z.object({
  kind:          z.literal('friendship'),
  minFriendship: z.number().int().min(0).max(255),
  timeOfDay:     z.enum(['day', 'night']).optional(),
});

/** Evolves when traded, optionally while holding a specific item. */
export const TradeEvolutionSchema = z.object({
  kind:        z.literal('trade'),
  heldItemId:  ItemIdSchema.optional(),
});

/** Evolves at a specific time of day regardless of other conditions. */
export const TimeOfDayEvolutionSchema = z.object({
  kind: z.literal('time_of_day'),
  time: z.enum(['day', 'night']),
});

/** Discriminated union of all supported evolution triggers. */
export const EvolutionMethodSchema = z.discriminatedUnion('kind', [
  LevelEvolutionSchema,
  ItemEvolutionSchema,
  FriendshipEvolutionSchema,
  TradeEvolutionSchema,
  TimeOfDayEvolutionSchema,
]);
export type EvolutionMethod = z.infer<typeof EvolutionMethodSchema>;

/** A single evolution entry: target species + trigger. */
export const EvolutionSchema = z.object({
  /** The species this creature evolves into. */
  to:     SpeciesIdSchema,
  method: EvolutionMethodSchema,
});
export type Evolution = z.infer<typeof EvolutionSchema>;

// ── SpeciesSchema ─────────────────────────────────────────────────────────────

/** Zod schema for a Species' complete static data record. */
export const SpeciesSchema = z.object({
  /** Unique snake_case identifier. */
  id:         SpeciesIdSchema,
  /** National Pokédex–style number (unique positive integer). */
  dexNumber:  z.number().int().positive(),
  /** Display name. */
  name:       z.string().min(1),
  /** Elemental type(s); a species has 1 or 2 types. */
  types:      z.array(CreatureTypeSchema).min(1).max(2),
  /** Intrinsic base stats before level, nature, IV, or EV scaling. */
  baseStats:  BaseStatsSchema,
  /** Available ability slots (at least a primary ability). */
  abilities:  SpeciesAbilitiesSchema,
  /** Catch rate (3–255); lower = harder to catch. */
  catchRate:  z.number().int().min(3).max(255),
  /** Base experience yield when defeated. */
  baseExp:    z.number().int().positive(),
  /** Growth rate determining the experience curve. */
  growthRate: GrowthRateSchema,
  /**
   * Gender ratio (0–8 steps from all-female to all-male); -1 = genderless.
   * Value 4 is 50/50 male/female.
   */
  genderRatio: z.union([z.number().int().min(0).max(8), z.literal(-1)]),
  /** Breeding egg groups (optional; absent = cannot breed). */
  eggGroups:  z.array(z.string().min(1)).optional(),
  /** EV yield granted to the winning creature's trainer. */
  evYield:    EvYieldSchema,
  /** Height in metres (positive). */
  heightM:    z.number().positive(),
  /** Weight in kilograms (positive). */
  weightKg:   z.number().positive(),
  /** Level-up learnset (sorted ascending by level). */
  learnset:   z.array(LearnsetEntrySchema),
  /** Move IDs learnable via Technical Machines. */
  tmMoves:    z.array(MoveIdSchema).optional(),
  /** Move IDs learnable from move tutors. */
  tutorMoves: z.array(MoveIdSchema).optional(),
  /** Possible evolutions; empty for final-stage species. */
  evolutions: z.array(EvolutionSchema),
  /** Sprite atlas key used by the client renderer. */
  spriteKey:  z.string().min(1),
  /** Cry audio key used by the client audio system. */
  cryKey:     z.string().min(1),
  /** Tags used by the encounter/spawn system (e.g. biome identifiers). */
  spawnTags:  z.array(z.string()),
  /** Special case: base HP 1 always evaluates to HP 1 (Shedinja rule). */
  fixedHp1:   z.boolean().optional(),
  /**
   * @deprecated Use {@link StatKeySchema} for stat-key validation.
   * Reserved for future cross-ref from stats helper.
   */
  _statKeyRef: StatKeySchema.optional(),
});
export type Species = z.infer<typeof SpeciesSchema>;
