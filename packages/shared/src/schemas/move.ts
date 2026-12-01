/**
 * @module schemas/move
 *
 * Zod schema and inferred TypeScript types for Move static game data.
 * A Move is a battle action a creature can use; its behaviour is fully
 * described by its schema fields plus an `effects` discriminated-union array.
 */
import { z } from 'zod';
import {
  CreatureTypeSchema,
  BattleStatKeySchema,
  StatusConditionSchema,
  MoveIdSchema,
} from '../types/primitives.js';

// ── Move effect discriminated union ───────────────────────────────────────────

/** Reserved – carries extra data for custom damage multipliers (future use). */
export const DamageModifierEffectSchema = z.object({
  kind: z.literal('damage_modifier'),
  handlerId: z.string().min(1),
});
export type DamageModifierEffect = z.infer<typeof DamageModifierEffectSchema>;

/** Attempts to inflict a non-volatile status condition on a target or the user. */
export const InflictStatusEffectSchema = z.object({
  kind: z.literal('inflict_status'),
  status: StatusConditionSchema,
  /** Percent chance of proc (0–100). Use 100 for guaranteed. */
  chance: z.number().int().min(0).max(100),
  target: z.enum(['target', 'user']),
});
export type InflictStatusEffect = z.infer<typeof InflictStatusEffectSchema>;

/** Applies a stage change to a battle stat. */
export const StatStageEffectSchema = z.object({
  kind: z.literal('stat_stage'),
  stat: BattleStatKeySchema,
  /** Number of stages to change; negative = decrease. */
  stages: z.number().int().min(-6).max(6),
  /** Percent chance of proc (0–100). */
  chance: z.number().int().min(0).max(100),
  target: z.enum(['target', 'user']),
});
export type StatStageEffect = z.infer<typeof StatStageEffectSchema>;

/** User takes a fraction of dealt damage as recoil. */
export const RecoilEffectSchema = z.object({
  kind: z.literal('recoil'),
  /** Fraction of damage dealt that becomes recoil (e.g. 0.33). */
  fractionOfDamage: z.number().gt(0).lte(1),
});
export type RecoilEffect = z.infer<typeof RecoilEffectSchema>;

/** User restores HP equal to a fraction of dealt damage (drain). */
export const DrainEffectSchema = z.object({
  kind: z.literal('drain'),
  /** Fraction of damage dealt that is restored as HP (e.g. 0.5). */
  fractionOfDamage: z.number().gt(0).lte(1),
});
export type DrainEffect = z.infer<typeof DrainEffectSchema>;

/** Directly restores a fraction of the target's or user's max HP. */
export const HealEffectSchema = z.object({
  kind: z.literal('heal'),
  /** Fraction of max HP to restore (e.g. 0.5). */
  fractionOfMaxHp: z.number().gt(0).lte(1),
});
export type HealEffect = z.infer<typeof HealEffectSchema>;

/** Move hits multiple times per use. */
export const MultiHitEffectSchema = z.object({
  kind: z.literal('multi_hit'),
  /** Minimum number of hits (≥1). */
  min: z.number().int().min(1),
  /** Maximum number of hits (≥ min). */
  max: z.number().int().min(1),
});
export type MultiHitEffect = z.infer<typeof MultiHitEffectSchema>;

/** Causes the target to flinch if it has not yet moved this turn. */
export const FlinchEffectSchema = z.object({
  kind: z.literal('flinch'),
  /** Percent chance of flinch (0–100). */
  chance: z.number().int().min(0).max(100),
});
export type FlinchEffect = z.infer<typeof FlinchEffectSchema>;

/**
 * Escape hatch for complex, bespoke move effects resolved by a handler
 * registry at runtime. The `handlerId` must match a registered key.
 */
export const CustomEffectSchema = z.object({
  kind: z.literal('custom'),
  handlerId: z.string().min(1),
});
export type CustomEffect = z.infer<typeof CustomEffectSchema>;

/** Discriminated union of all possible move effects. */
export const MoveEffectSchema = z.discriminatedUnion('kind', [
  DamageModifierEffectSchema,
  InflictStatusEffectSchema,
  StatStageEffectSchema,
  RecoilEffectSchema,
  DrainEffectSchema,
  HealEffectSchema,
  MultiHitEffectSchema,
  FlinchEffectSchema,
  CustomEffectSchema,
]);
export type MoveEffect = z.infer<typeof MoveEffectSchema>;

// ── Move flags ────────────────────────────────────────────────────────────────

/** Zod schema for move flags that modify battle interaction rules. */
export const MoveFlagSchema = z.enum([
  'contact',      // Makes physical contact; triggers contact-based abilities.
  'sound',        // Sound-based; ignores Substitute.
  'punch',        // Punching move; boosted by Iron Fist.
  'protectable',  // Blocked by Protect / Detect.
  'mirror',       // Can be reflected by Mirror Move.
  'gravity',      // Disabled while Gravity is active.
  'defrost',      // Thaws a frozen user before use.
  'distance',     // Can target any opposing mon in multi-battles.
  'bite',         // Biting move; boosted by Strong Jaw.
  'powder',       // Powder/spore move; blocked by Overcoat / grass-types.
  'pulse',        // Pulse/wave move; boosted by Mega Launcher.
  'ballistics',   // Ballistic move; blocked by Bulletproof.
  'mental',       // Psychological move; blocked by Mental Herb.
  'nonsky',       // Cannot be used while airborne (Sky Drop).
  'dance',        // Dance move; triggers Dancer ability.
]);
export type MoveFlag = z.infer<typeof MoveFlagSchema>;

// ── MoveSchema ────────────────────────────────────────────────────────────────

/** Zod schema for a Move's complete static data record. */
export const MoveSchema = z.object({
  /** Unique snake_case identifier. */
  id: MoveIdSchema,
  /** Display name. */
  name: z.string().min(1),
  /** Elemental type of this move. */
  type: CreatureTypeSchema,
  /** Whether the move deals physical, special, or no damage. */
  category: z.enum(['physical', 'special', 'status']),
  /**
   * Base power; `null` for moves whose damage is calculated differently
   * (e.g. fixed-damage or status moves with 0 power).
   */
  power: z.number().int().positive().nullable(),
  /**
   * Accuracy percentage (1–100); `null` for moves that always hit
   * or whose accuracy bypasses the accuracy check.
   */
  accuracy: z.number().int().min(1).max(100).nullable(),
  /** Base PP (Power Points), 1–64. */
  pp: z.number().int().min(1).max(64),
  /** Priority bracket, −7 to +5. Higher = moves first within its turn. */
  priority: z.number().int().min(-7).max(5),
  /** Which targets this move hits. */
  target: z.enum([
    'single_enemy', 'single_ally', 'self',
    'all_enemies', 'all_allies', 'all_others', 'field',
  ]),
  /** Interaction flags used by abilities and battle rules. */
  flags: z.array(MoveFlagSchema),
  /** Number of guaranteed crit-stage boosts from this move (0–3). */
  critStage: z.number().int().min(0).max(3).default(0),
  /** Ordered list of additional effects applied during/after damage resolution. */
  effects: z.array(MoveEffectSchema),
});
export type Move = z.infer<typeof MoveSchema>;
