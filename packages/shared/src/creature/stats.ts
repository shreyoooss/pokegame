/**
 * @module creature/stats
 *
 * Pure stat calculation functions and battle stat stage multiplier logic.
 *
 * @assumption Formulas adhere to the standard Pokémon Gen 3+ formulas:
 *   HP    = floor((2*B + IV + floor(EV/4)) * L / 100) + L + 10
 *   other = floor( (floor((2*B + IV + floor(EV/4)) * L / 100) + 5) * natureMult )
 * Special case: a species with base HP 1 always has HP stat 1 (Shedinja rule) — gated behind `fixedHp1`.
 */
import type { StatKey } from '../types/primitives.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { GameRegistry } from '../state/registry.js';
import { getNatureMultiplier } from '../schemas/nature.js';

// ── Pure stat calculation ─────────────────────────────────────────────────────

/**
 * Calculates a single stat value using the standard Pokémon Gen 3+ stat formula.
 *
 * @param base       - Base stat of the species (1–255).
 * @param iv         - Individual Value (0–31).
 * @param ev         - Effort Value (0–252).
 * @param level      - Creature level (1–100).
 * @param natureMult - Nature multiplier (0.9, 1.0, or 1.1; 1.0 for HP).
 * @param isHp       - Whether this stat is HP.
 * @param fixedHp1   - Whether this species has the fixed 1 HP trait (e.g. Shedinja).
 *
 * @example
 * ```ts
 * // Mew at level 100 (Base 100, IV 31, EV 252, neutral nature)
 * calcStat(100, 31, 252, 100, 1.0, true);  // 404 (HP)
 * calcStat(100, 31, 252, 100, 1.0, false); // 299 (Atk)
 * ```
 */
export function calcStat(
  base: number,
  iv: number,
  ev: number,
  level: number,
  natureMult: number,
  isHp: boolean,
  fixedHp1 = false,
): number {
  if (isHp) {
    if (fixedHp1) return 1;
    const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
    return core + level + 10;
  }
  const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
  return Math.floor((core + 5) * natureMult);
}

/**
 * Calculates all 6 actual stats for a given creature instance.
 *
 * @param instance - The creature instance to compute stats for.
 * @param registry - Game registry containing the species and nature data.
 * @throws {Error} If the creature's species or nature cannot be found in the registry.
 */
export function calcAllStats(
  instance: CreatureInstance,
  registry: GameRegistry,
): Record<StatKey, number> {
  const speciesRes = registry.getSpecies(instance.speciesId);
  if (!speciesRes.ok) {
    throw new Error(`Species '${instance.speciesId}' not found in registry`);
  }
  const natureRes = registry.getNature(instance.nature);
  if (!natureRes.ok) {
    throw new Error(`Nature '${instance.nature}' not found in registry`);
  }

  const species = speciesRes.value;
  const nature = natureRes.value;
  const stats: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
  const result: Partial<Record<StatKey, number>> = {};

  for (const stat of stats) {
    const isHp = stat === 'hp';
    const natureMult = isHp ? 1.0 : getNatureMultiplier(nature, stat);
    const base = species.baseStats[stat];
    const iv = instance.ivs[stat];
    const ev = instance.evs[stat];
    const fixedHp1 = Boolean(species.fixedHp1);
    result[stat] = calcStat(base, iv, ev, instance.level, natureMult, isHp, fixedHp1);
  }

  return result as Record<StatKey, number>;
}

// ── Stat stage multipliers ────────────────────────────────────────────────────

/**
 * Returns the effective multiplier for a stat stage in [-6, 6].
 *
 * Standard Pokémon formulas:
 * - `main` (atk, def, spa, spd, spe):
 *   stage >= 0: (2 + stage) / 2
 *   stage < 0:  2 / (2 - stage)
 * - `accuracy` (acc, eva):
 *   stage >= 0: (3 + stage) / 3
 *   stage < 0:  3 / (3 - stage)
 *
 * @param stage - Battle stat stage in the range [-6, 6].
 * @param kind  - Whether this is a main combat stat or an accuracy/evasion stat.
 */
export function getStatStageMultiplier(
  stage: number,
  kind: 'main' | 'accuracy',
): number {
  const s = Math.max(-6, Math.min(6, Math.trunc(stage)));
  if (kind === 'main') {
    return s >= 0 ? (2 + s) / 2 : 2 / (2 - s);
  }
  return s >= 0 ? (3 + s) / 3 : 3 / (3 - s);
}
