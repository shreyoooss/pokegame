/**
 * @module schemas/ability
 *
 * Zod schema and inferred TypeScript types for Ability static game data.
 * Abilities are passive effects attached to creatures; their runtime
 * implementation is looked up by `handlerId` in an ability-hook registry.
 */
import { z } from 'zod';
import { AbilityIdSchema } from '../types/primitives.js';

// ── Ability hook events ───────────────────────────────────────────────────────

/** Zod schema for the event types an ability hook can subscribe to. */
export const AbilityHookEventSchema = z.enum([
  'on_switch_in',    // Fires when the creature enters battle.
  'on_switch_out',   // Fires when the creature leaves battle.
  'on_damage_taken', // Fires after the creature receives damage.
  'on_before_move',  // Fires before the creature uses a move.
  'on_after_move',   // Fires after the creature uses a move.
  'on_end_turn',     // Fires at the end of each turn.
  'on_stat_change',  // Fires when a stat stage changes.
  'on_weather_set',  // Fires when weather changes.
  'on_field_change', // Fires when terrain or field conditions change.
]);
export type AbilityHookEvent = z.infer<typeof AbilityHookEventSchema>;

/** A single event subscription that delegates to a named handler. */
export const AbilityHookSchema = z.object({
  /** Battle event that triggers this hook. */
  event: AbilityHookEventSchema,
  /**
   * Key into the ability-handler registry that provides the runtime logic.
   * Must be registered before the ability is used in battle.
   */
  handlerId: z.string().min(1),
});
export type AbilityHook = z.infer<typeof AbilityHookSchema>;

// ── AbilitySchema ─────────────────────────────────────────────────────────────

/** Zod schema for an Ability's complete static data record. */
export const AbilitySchema = z.object({
  /** Unique snake_case identifier. */
  id: AbilityIdSchema,
  /** Display name. */
  name: z.string().min(1),
  /** Flavour/mechanical description shown to the player. */
  description: z.string(),
  /**
   * Ordered list of event hooks this ability registers.
   * An empty array is valid for placeholder abilities.
   */
  hooks: z.array(AbilityHookSchema),
});
export type Ability = z.infer<typeof AbilitySchema>;
