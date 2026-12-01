/**
 * @module creature/experience
 *
 * Pure experience curves, level calculation, and exp gain application.
 *
 * @assumption Implements standard Gen 3+ formulas for all 6 growth rates:
 *   - Fast: 4n^3 / 5
 *   - Medium Fast: n^3
 *   - Medium Slow: 6/5 n^3 - 15n^2 + 100n - 140
 *   - Slow: 5n^3 / 4
 *   - Erratic: piecewise based on level brackets
 *   - Fluctuating: piecewise based on level brackets
 */
import type { GrowthRate, MoveId, SpeciesId } from '../types/primitives.js';
import type { Species } from '../schemas/species.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { GameRegistry } from '../state/registry.js';
import { calcStat } from './stats.js';

// ── Growth curve formulas ─────────────────────────────────────────────────────

/**
 * Returns the total cumulative experience required to reach a specific level
 * for a given growth rate.
 *
 * Level 1 always returns 0 experience.
 *
 * @param growthRate - The species growth curve.
 * @param level      - Target level (1–100).
 */
export function expForLevel(growthRate: GrowthRate, level: number): number {
  const n = Math.max(1, Math.min(100, Math.trunc(level)));
  if (n <= 1) return 0;

  switch (growthRate) {
    case 'fast':
      return Math.floor((4 * Math.pow(n, 3)) / 5);

    case 'medium_fast':
      return Math.pow(n, 3);

    case 'medium_slow':
      return Math.max(
        0,
        Math.floor(1.2 * Math.pow(n, 3) - 15 * Math.pow(n, 2) + 100 * n - 140),
      );

    case 'slow':
      return Math.floor((5 * Math.pow(n, 3)) / 4);

    case 'erratic': {
      if (n < 50) {
        return Math.floor((Math.pow(n, 3) * (100 - n)) / 50);
      }
      if (n < 68) {
        return Math.floor((Math.pow(n, 3) * (150 - n)) / 100);
      }
      if (n < 98) {
        return Math.floor(
          (Math.pow(n, 3) * Math.floor((1911 - 10 * n) / 3)) / 500,
        );
      }
      return Math.floor((Math.pow(n, 3) * (160 - n)) / 100);
    }

    case 'fluctuating': {
      if (n < 15) {
        return Math.floor(
          (Math.pow(n, 3) * (Math.floor((n + 1) / 3) + 24)) / 50,
        );
      }
      if (n < 36) {
        return Math.floor((Math.pow(n, 3) * (n + 14)) / 50);
      }
      return Math.floor(
        (Math.pow(n, 3) * (Math.floor(n / 2) + 32)) / 50,
      );
    }
  }
}

/**
 * Returns the highest level (1–100) attained with a given cumulative experience.
 *
 * @param growthRate - The species growth curve.
 * @param exp        - Accumulated experience points.
 */
export function levelFromExp(growthRate: GrowthRate, exp: number): number {
  if (exp <= 0) return 1;

  let low = 1;
  let high = 100;
  let result = 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (expForLevel(growthRate, mid) <= exp) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

// ── EXP Gain calculation ──────────────────────────────────────────────────────

/** Parameters for calculating battle experience gain. */
export interface CalcExpGainParams {
  /** The defeated species. */
  readonly defeatedSpecies: Species;
  /** Level of the defeated creature. */
  readonly defeatedLevel: number;
  /** Number of active battle participants sharing exp (defaults to 1). */
  readonly participants?: number;
  /** Whether the battle was against another trainer (1.5x multiplier). */
  readonly isTrainerBattle?: boolean;
  /** Whether the receiving creature holds a Lucky Egg (1.5x multiplier). */
  readonly hasLuckyEgg?: boolean;
}

/**
 * Calculates experience points rewarded for defeating a wild or trainer creature.
 *
 * Standard formula:
 *   Exp = floor( (b * L / 7) * (1 / s) * t * e )
 */
export function calcExpGain(params: CalcExpGainParams): number {
  const {
    defeatedSpecies,
    defeatedLevel,
    participants = 1,
    isTrainerBattle = false,
    hasLuckyEgg = false,
  } = params;

  const b = defeatedSpecies.baseExp;
  const L = Math.max(1, defeatedLevel);
  const s = Math.max(1, participants);
  const t = isTrainerBattle ? 1.5 : 1.0;
  const e = hasLuckyEgg ? 1.5 : 1.0;

  return Math.max(1, Math.floor(((b * L) / 7) * (1 / s) * t * e));
}

// ── Apply EXP gain ────────────────────────────────────────────────────────────

/** Result of applying experience to a creature instance. */
export interface ApplyExpGainResult {
  /** New updated creature instance (immutable). */
  readonly instance: CreatureInstance;
  /** Number of levels gained in this step (0 if no level up). */
  readonly levelsGained: number;
  /** Newly learned or candidate move IDs unlocked at newly reached levels. */
  readonly newMovesAvailable: readonly MoveId[];
  /** Evolution target species ID if level condition is met; otherwise null. */
  readonly evolutionAvailable: SpeciesId | null;
}

/**
 * Pure function that awards experience points to a creature, computing level-ups,
 * stat-based HP increases, newly available learnset moves, and evolution availability.
 *
 * Never mutates the input instance.
 *
 * @param instance - Current creature instance.
 * @param amount   - Experience points to add (non-negative).
 * @param registry - Registry containing species and move data.
 * @throws {Error} If the creature's species cannot be found in the registry.
 */
export function applyExpGain(
  instance: CreatureInstance,
  amount: number,
  registry: GameRegistry,
): ApplyExpGainResult {
  const speciesRes = registry.getSpecies(instance.speciesId);
  if (!speciesRes.ok) {
    throw new Error(`Species '${instance.speciesId}' not found in registry`);
  }
  const species = speciesRes.value;

  const validAmount = Math.max(0, Math.trunc(amount));
  const newExp = instance.exp + validAmount;
  const newLevel = Math.min(100, levelFromExp(species.growthRate, newExp));
  const levelsGained = newLevel - instance.level;

  let newMovesAvailable: MoveId[] = [];
  let evolutionAvailable: SpeciesId | null = null;
  let currentHp = instance.currentHp;

  if (levelsGained > 0) {
    // 1. Gather learnset moves between (oldLevel + 1) and newLevel
    const existingMoveIds = new Set(instance.moves.map((m) => m.moveId));
    const newlyLearned = species.learnset
      .filter((entry) => entry.level > instance.level && entry.level <= newLevel)
      .map((entry) => entry.moveId)
      .filter((id) => !existingMoveIds.has(id));

    // Deduplicate preserving order
    newMovesAvailable = Array.from(new Set(newlyLearned));

    // 2. Check for level-based evolutions
    const levelEvo = species.evolutions.find(
      (evo) => evo.method.kind === 'level' && newLevel >= evo.method.level,
    );
    if (levelEvo) {
      evolutionAvailable = levelEvo.to;
    }

    // 3. Adjust HP: creature gains HP equal to the increase in max HP
    const fixedHp1 = Boolean(species.fixedHp1);
    const oldMaxHp = calcStat(
      species.baseStats.hp,
      instance.ivs.hp,
      instance.evs.hp,
      instance.level,
      1.0,
      true,
      fixedHp1,
    );
    const newMaxHp = calcStat(
      species.baseStats.hp,
      instance.ivs.hp,
      instance.evs.hp,
      newLevel,
      1.0,
      true,
      fixedHp1,
    );
    const hpGain = Math.max(0, newMaxHp - oldMaxHp);
    currentHp = Math.min(newMaxHp, instance.currentHp + hpGain);
  }

  const updatedInstance: CreatureInstance = {
    ...instance,
    exp: newExp,
    level: newLevel,
    currentHp,
  };

  return {
    instance: updatedInstance,
    levelsGained,
    newMovesAvailable,
    evolutionAvailable,
  };
}
