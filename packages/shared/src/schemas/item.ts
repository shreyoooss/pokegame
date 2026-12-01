/**
 * @module schemas/item
 *
 * Zod schemas and inferred TypeScript types for static Item game data.
 * Items belong to an inventory pocket, have pricing / stack limits / usable locations,
 * and define their behavior via an `effect` discriminated union.
 */
import { z } from 'zod';
import {
  ItemIdSchema,
  MoveIdSchema,
  StatKeySchema,
  BattleStatKeySchema,
  StatusConditionSchema,
} from '../types/primitives.js';

// ── Pockets ───────────────────────────────────────────────────────────────────

/** Zod schema for bag pockets. */
export const PocketSchema = z.enum([
  'key',
  'battle',
  'catching',
  'medicine',
  'misc',
  'tm',
]);
export type Pocket = z.infer<typeof PocketSchema>;

// ── Usage locations ───────────────────────────────────────────────────────────

/** Where the item can be actively used. */
export const ItemUseLocationSchema = z.enum([
  'overworld',
  'battle',
  'on_creature',
]);
export type ItemUseLocation = z.infer<typeof ItemUseLocationSchema>;

// ── Item effects (discriminated union) ─────────────────────────────────────────

/** Restores HP to a creature (flat amount or fraction of max HP). */
export const HealHpEffectSchema = z.object({
  kind: z.literal('heal_hp'),
  amount: z.union([
    z.number().int().positive(),
    z.object({
      fractionOfMax: z.number().positive().lte(1),
    }),
  ]),
});
export type HealHpEffect = z.infer<typeof HealHpEffectSchema>;

/** Cures one or more non-volatile status conditions, or all of them. */
export const CureStatusEffectSchema = z.object({
  kind: z.literal('cure_status'),
  statuses: z.union([z.array(StatusConditionSchema).min(1), z.literal('all')]),
});
export type CureStatusEffect = z.infer<typeof CureStatusEffectSchema>;

/** Revives a fainted creature, restoring a fraction of its max HP. */
export const ReviveEffectSchema = z.object({
  kind: z.literal('revive'),
  fractionOfMax: z.number().positive().lte(1),
});
export type ReviveEffect = z.infer<typeof ReviveEffectSchema>;

/** Restores PP for a single move or all moves of a creature. */
export const RestorePpEffectSchema = z.object({
  kind: z.literal('restore_pp'),
  amount: z.union([z.number().int().positive(), z.literal('all')]),
  scope: z.enum(['one_move', 'all_moves']),
});
export type RestorePpEffect = z.infer<typeof RestorePpEffectSchema>;

/** Boosts a battle stat stage during an active battle (e.g. X Attack). */
export const StatBoostBattleEffectSchema = z.object({
  kind: z.literal('stat_boost_battle'),
  stat: BattleStatKeySchema,
  stages: z.number().int().min(1).max(6),
});
export type StatBoostBattleEffect = z.infer<typeof StatBoostBattleEffectSchema>;

/** Catch rate multiplier and optional conditional triggers for catching wild creatures. */
export const CatchBallEffectSchema = z.object({
  kind: z.literal('catch_ball'),
  catchMultiplier: z.number().positive(),
  conditionalMultipliers: z
    .array(
      z.object({
        condition: z.string().min(1),
        multiplier: z.number().positive(),
      }),
    )
    .optional(),
});
export type CatchBallEffect = z.infer<typeof CatchBallEffectSchema>;

/** Triggers item-based species evolution (e.g. Fire Stone, Water Stone). */
export const EvolutionStoneEffectSchema = z.object({
  kind: z.literal('evolution_stone'),
});
export type EvolutionStoneEffect = z.infer<typeof EvolutionStoneEffectSchema>;

/** Teaches a move directly to a creature (e.g. TM / HM). */
export const TeachMoveEffectSchema = z.object({
  kind: z.literal('teach_move'),
  moveId: MoveIdSchema,
});
export type TeachMoveEffect = z.infer<typeof TeachMoveEffectSchema>;

/** Grants 10 EVs in a specific stat up to the standard caps (e.g. Protein, Calcium). */
export const EvVitaminEffectSchema = z.object({
  kind: z.literal('ev_vitamin'),
  stat: StatKeySchema,
});
export type EvVitaminEffect = z.infer<typeof EvVitaminEffectSchema>;

/** Unlocks a story progression or state flag in the overworld (e.g. Bicycle, Town Map). */
export const KeyItemEffectSchema = z.object({
  kind: z.literal('key_item'),
  flagId: z.string().min(1),
});
export type KeyItemEffect = z.infer<typeof KeyItemEffectSchema>;

/** Escape hatch for custom/complex item handlers. */
export const CustomItemEffectSchema = z.object({
  kind: z.literal('custom'),
  handlerId: z.string().min(1),
});
export type CustomItemEffect = z.infer<typeof CustomItemEffectSchema>;

/** Discriminated union of all item effect kinds. */
export const ItemEffectSchema = z.discriminatedUnion('kind', [
  HealHpEffectSchema,
  CureStatusEffectSchema,
  ReviveEffectSchema,
  RestorePpEffectSchema,
  StatBoostBattleEffectSchema,
  CatchBallEffectSchema,
  EvolutionStoneEffectSchema,
  TeachMoveEffectSchema,
  EvVitaminEffectSchema,
  KeyItemEffectSchema,
  CustomItemEffectSchema,
]);
export type ItemEffect = z.infer<typeof ItemEffectSchema>;

// ── ItemSchema ────────────────────────────────────────────────────────────────

/** Zod schema for an Item's complete static data definition. */
export const ItemSchema = z.object({
  /** Unique snake_case identifier. */
  id: ItemIdSchema,
  /** Display name. */
  name: z.string().min(1),
  /** Flavour/mechanical description. */
  description: z.string(),
  /** Inventory pocket where this item is stored. */
  pocket: PocketSchema,
  /** Purchase price (0 = unsellable/unpurchasable). */
  price: z.number().int().min(0),
  /** Resale price to shopkeepers. */
  sellPrice: z.number().int().min(0),
  /** Maximum number of this item per inventory slot (default 99; 1 for key items). */
  stackLimit: z.number().int().min(1).default(99),
  /** Contexts where this item can be used. */
  usableIn: z.array(ItemUseLocationSchema),
  /** Whether the item is consumed upon use. */
  consumable: z.boolean(),
  /** The functional effect applied when used. */
  effect: ItemEffectSchema,
});
export type Item = z.infer<typeof ItemSchema>;
