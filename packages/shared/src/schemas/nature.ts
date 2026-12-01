/**
 * @module schemas/nature
 *
 * Zod schema, inferred TypeScript types, the full 25-nature data constant,
 * and the getNatureMultiplier helper function.
 *
 * @assumption Natures affect only the five non-HP battle stats (atk, def,
 * spa, spd, spe). HP is never boosted or penalised by any nature. The
 * multiplier is +10% for the boosted stat and −10% for the penalised stat;
 * neutral natures return 1.0 for all stats.
 */
import { z } from 'zod';
import { NatureStatSchema } from '../types/primitives.js';
import type { StatKey } from '../types/primitives.js';

// ── NatureSchema ──────────────────────────────────────────────────────────────

/** Zod schema for a single nature entry. */
export const NatureSchema = z.object({
  /** Unique lowercase identifier (e.g. `'adamant'`). */
  id: z.string().min(1),
  /** Display name (e.g. `'Adamant'`). */
  name: z.string().min(1),
  /**
   * The stat boosted by 10%; `null` for neutral natures (same increased/
   * decreased stat, e.g. Hardy).
   */
  increased: NatureStatSchema.nullable(),
  /**
   * The stat penalised by 10%; `null` for neutral natures.
   */
  decreased: NatureStatSchema.nullable(),
});
export type Nature = z.infer<typeof NatureSchema>;

// ── Nature data ───────────────────────────────────────────────────────────────

/**
 * Complete set of the 25 standard natures.
 * Neutral natures (Hardy, Docile, Serious, Bashful, Quirky) have both
 * `increased` and `decreased` set to `null`.
 */
export const NATURES: readonly Nature[] = [
  // Atk boosted
  { id: 'hardy',   name: 'Hardy',   increased: null,  decreased: null  },
  { id: 'lonely',  name: 'Lonely',  increased: 'atk', decreased: 'def' },
  { id: 'brave',   name: 'Brave',   increased: 'atk', decreased: 'spe' },
  { id: 'adamant', name: 'Adamant', increased: 'atk', decreased: 'spa' },
  { id: 'naughty', name: 'Naughty', increased: 'atk', decreased: 'spd' },
  // Def boosted
  { id: 'bold',    name: 'Bold',    increased: 'def', decreased: 'atk' },
  { id: 'docile',  name: 'Docile',  increased: null,  decreased: null  },
  { id: 'relaxed', name: 'Relaxed', increased: 'def', decreased: 'spe' },
  { id: 'impish',  name: 'Impish',  increased: 'def', decreased: 'spa' },
  { id: 'lax',     name: 'Lax',     increased: 'def', decreased: 'spd' },
  // Spe boosted
  { id: 'timid',   name: 'Timid',   increased: 'spe', decreased: 'atk' },
  { id: 'hasty',   name: 'Hasty',   increased: 'spe', decreased: 'def' },
  { id: 'serious', name: 'Serious', increased: null,  decreased: null  },
  { id: 'jolly',   name: 'Jolly',   increased: 'spe', decreased: 'spa' },
  { id: 'naive',   name: 'Naive',   increased: 'spe', decreased: 'spd' },
  // SpA boosted
  { id: 'modest',  name: 'Modest',  increased: 'spa', decreased: 'atk' },
  { id: 'mild',    name: 'Mild',    increased: 'spa', decreased: 'def' },
  { id: 'quiet',   name: 'Quiet',   increased: 'spa', decreased: 'spe' },
  { id: 'bashful', name: 'Bashful', increased: null,  decreased: null  },
  { id: 'rash',    name: 'Rash',    increased: 'spa', decreased: 'spd' },
  // SpD boosted
  { id: 'calm',    name: 'Calm',    increased: 'spd', decreased: 'atk' },
  { id: 'gentle',  name: 'Gentle',  increased: 'spd', decreased: 'def' },
  { id: 'sassy',   name: 'Sassy',   increased: 'spd', decreased: 'spe' },
  { id: 'careful', name: 'Careful', increased: 'spd', decreased: 'spa' },
  { id: 'quirky',  name: 'Quirky',  increased: null,  decreased: null  },
] as const;

// ── Helper ────────────────────────────────────────────────────────────────────

/**
 * Returns the nature's stat multiplier for the given stat key.
 *
 * - `1.1` if the nature boosts this stat.
 * - `0.9` if the nature penalises this stat.
 * - `1.0` otherwise (neutral nature, HP, or unaffected stat).
 *
 * @param nature - The nature to query.
 * @param stat   - The base stat to get the multiplier for.
 *
 * @example
 * ```ts
 * const adamant = NATURES.find(n => n.id === 'adamant')!;
 * getNatureMultiplier(adamant, 'atk'); // 1.1
 * getNatureMultiplier(adamant, 'spa'); // 0.9
 * getNatureMultiplier(adamant, 'hp');  // 1.0
 * ```
 */
export function getNatureMultiplier(nature: Nature, stat: StatKey): number {
  if (nature.increased !== null && nature.increased === stat) return 1.1;
  if (nature.decreased !== null && nature.decreased === stat) return 0.9;
  return 1.0;
}
