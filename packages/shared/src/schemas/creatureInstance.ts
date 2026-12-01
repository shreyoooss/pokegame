/**
 * @module schemas/creatureInstance
 *
 * Zod schema and inferred TypeScript types for a mutable creature instance
 * (e.g., in a player party, PC box, or active in wild/trainer battles).
 *
 * @assumption All state is JSON-serializable. EVs are capped at 252 per stat
 * and 510 total across all stats. UUID is used for globally unique instance ID.
 */
import { z } from 'zod';
import {
  SpeciesIdSchema,
  NatureIdSchema,
  MoveIdSchema,
  ItemIdSchema,
  ZoneIdSchema,
  StatusConditionSchema,
} from '../types/primitives.js';

// ── Individual Values (IVs) ───────────────────────────────────────────────────

/** Zod schema for IVs (0–31 per stat). */
export const CreatureIvsSchema = z.object({
  hp:  z.number().int().min(0).max(31),
  atk: z.number().int().min(0).max(31),
  def: z.number().int().min(0).max(31),
  spa: z.number().int().min(0).max(31),
  spd: z.number().int().min(0).max(31),
  spe: z.number().int().min(0).max(31),
}).readonly();
export type CreatureIvs = z.infer<typeof CreatureIvsSchema>;

// ── Effort Values (EVs) ───────────────────────────────────────────────────────

/**
 * Zod schema for EVs (0–252 per stat, sum <= 510).
 */
export const CreatureEvsSchema = z
  .object({
    hp:  z.number().int().min(0).max(252),
    atk: z.number().int().min(0).max(252),
    def: z.number().int().min(0).max(252),
    spa: z.number().int().min(0).max(252),
    spd: z.number().int().min(0).max(252),
    spe: z.number().int().min(0).max(252),
  })
  .readonly()
  .refine(
    (evs) => evs.hp + evs.atk + evs.def + evs.spa + evs.spd + evs.spe <= 510,
    { message: 'Total EVs must not exceed 510' },
  );
export type CreatureEvs = z.infer<typeof CreatureEvsSchema>;

// ── Move slot ─────────────────────────────────────────────────────────────────

/** A single move slot with current PP, max PP, and applied PP Ups. */
export const CreatureInstanceMoveSchema = z.object({
  moveId: MoveIdSchema,
  pp:     z.number().int().min(0),
  maxPp:  z.number().int().min(1),
  ppUps:  z.number().int().min(0).max(3),
}).readonly();
export type CreatureInstanceMove = z.infer<typeof CreatureInstanceMoveSchema>;

// ── CreatureInstanceSchema ────────────────────────────────────────────────────

/** Zod schema for a full creature instance record. */
export const CreatureInstanceSchema = z.object({
  /** Globally unique UUID identifying this specific creature. */
  uid:               z.string().uuid(),
  /** The species this instance belongs to. */
  speciesId:         SpeciesIdSchema,
  /** Player-assigned nickname (max 12 characters); null if not nicknamed. */
  nickname:          z.string().max(12).nullable(),
  /** Current level (1–100). */
  level:             z.number().int().min(1).max(100),
  /** Total accumulated experience points. */
  exp:               z.number().int().min(0),
  /** The creature's nature (e.g. 'adamant'). */
  nature:            NatureIdSchema,
  /** Which ability slot from the species data is active. */
  abilitySlot:       z.enum(['primary', 'secondary', 'hidden']),
  /** Creature gender. */
  gender:            z.enum(['male', 'female', 'none']),
  /** Whether the creature has shiny coloration. */
  isShiny:           z.boolean(),
  /** Intrinsic Individual Values (0–31). */
  ivs:               CreatureIvsSchema,
  /** Accumulated Effort Values (0–252 each, sum <= 510). */
  evs:               CreatureEvsSchema,
  /** Current hit points (0 = fainted). */
  currentHp:         z.number().int().min(0),
  /** Active non-volatile status condition, if any. */
  status:            StatusConditionSchema.nullable(),
  /** Counter associated with status (e.g. turns slept, toxic counter). */
  statusCounter:     z.number().int().min(0),
  /** Known moves (1 to 4). */
  moves:             z.array(CreatureInstanceMoveSchema).min(1).max(4).readonly(),
  /** Friendship value (0–255). */
  friendship:        z.number().int().min(0).max(255),
  /** Held item, if any. */
  heldItemId:        ItemIdSchema.nullable(),
  /** Original Trainer ID. */
  originalTrainerId: z.string().min(1),
  /** Item ID of the Pokéball used to catch this creature. */
  caughtBallId:      ItemIdSchema,
  /** Zone ID where this creature was encountered/met. */
  metLocationId:     ZoneIdSchema.nullable(),
  /** Level at which the creature was met. */
  metLevel:          z.number().int().min(1).max(100),
  /** Schema version for forward-compatibility / migrations. */
  schemaVersion:     z.literal(1),
});
export type CreatureInstance = z.infer<typeof CreatureInstanceSchema>;
