/**
 * @module creature/factory
 *
 * Creature factory, healing, EV application, and move learning functions.
 *
 * @assumption UIDs are generated deterministically using the provided Rng
 * (RFC4122 v4 compliant format) to guarantee reproducibility from seeds with
 * no external dependencies on Node or browser crypto.
 */
import type {
  SpeciesId,
  NatureId,
  MoveId,
  ItemId,
  ZoneId,
  StatKey,
} from '../types/primitives.js';
import type { Rng } from '../rng/rng.js';
import type { CreatureInstance, CreatureInstanceMove } from '../schemas/creatureInstance.js';
import type { Move } from '../schemas/move.js';
import type { EvYield } from '../schemas/species.js';
import type { GameRegistry } from '../state/registry.js';
import { NATURES } from '../schemas/nature.js';
import { ok, err } from '../util/result.js';
import type { Result } from '../util/result.js';
import { calcStat, calcAllStats } from './stats.js';
import { expForLevel } from './experience.js';

// ── Deterministic UUID generator ──────────────────────────────────────────────

const HEX_CHARS = '0123456789abcdef';

/**
 * Generates an RFC 4122 v4 compliant UUID using the injected RNG.
 * Pure and deterministic with zero Node/DOM imports.
 */
export function generateDeterministicUuid(rng: Rng): string {
  let uuid = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      uuid += '-';
    } else if (i === 14) {
      uuid += '4'; // version 4
    } else if (i === 19) {
      // RFC4122 variant: 10xx in binary -> 8, 9, a, or b
      const r = (rng.int(0, 15) & 0x3) | 0x8;
      const ch = HEX_CHARS[r];
      uuid += ch !== undefined ? ch : '8';
    } else {
      const ch = HEX_CHARS[rng.int(0, 15)];
      uuid += ch !== undefined ? ch : '0';
    }
  }
  return uuid;
}

// ── Create creature ───────────────────────────────────────────────────────────

/** Overrides for creature instantiation. */
export interface CreateCreatureOverrides {
  readonly uid?: string;
  readonly nickname?: string | null;
  readonly nature?: NatureId;
  readonly abilitySlot?: 'primary' | 'secondary' | 'hidden';
  readonly gender?: 'male' | 'female' | 'none';
  readonly isShiny?: boolean;
  readonly ivs?: Partial<Record<StatKey, number>>;
  readonly evs?: Partial<Record<StatKey, number>>;
  readonly moves?: readonly MoveId[];
  readonly friendship?: number;
  readonly heldItemId?: ItemId | null;
  readonly originalTrainerId?: string;
  readonly caughtBallId?: ItemId;
  readonly metLocationId?: ZoneId | null;
  readonly metLevel?: number;
}

/** Parameters passed to `createCreature`. */
export interface CreateCreatureParams {
  readonly speciesId: SpeciesId;
  readonly level: number;
  readonly rng: Rng;
  readonly registry: GameRegistry;
  readonly shinyRate?: number; // defaults to 1 / 4096
  readonly overrides?: CreateCreatureOverrides;
}

/** Errors that can occur during creature creation. */
export type FactoryError =
  | { readonly code: 'SPECIES_NOT_FOUND'; readonly speciesId: SpeciesId }
  | { readonly code: 'INVALID_PARAM'; readonly message: string };

/**
 * Creates a brand new, fully initialised CreatureInstance.
 *
 * Rolls random IVs (0–31), nature, gender (based on species ratio), shiny
 * status, ability slot, and populates the moveset with up to the 4 most
 * recently learned moves at or below the creature's level.
 *
 * @param params - Species, level, rng, registry, and optional overrides.
 */
export function createCreature(
  params: CreateCreatureParams,
): Result<CreatureInstance, FactoryError> {
  const { speciesId, level, rng, registry, shinyRate = 1 / 4096, overrides } = params;

  if (level < 1 || level > 100) {
    return err({ code: 'INVALID_PARAM', message: `Level must be 1–100 (got ${level})` });
  }

  const speciesRes = registry.getSpecies(speciesId);
  if (!speciesRes.ok) {
    return err({ code: 'SPECIES_NOT_FOUND', speciesId });
  }
  const species = speciesRes.value;

  // 1. IVs (0–31)
  const ivs: Record<StatKey, number> = {
    hp:  overrides?.ivs?.hp  ?? rng.int(0, 31),
    atk: overrides?.ivs?.atk ?? rng.int(0, 31),
    def: overrides?.ivs?.def ?? rng.int(0, 31),
    spa: overrides?.ivs?.spa ?? rng.int(0, 31),
    spd: overrides?.ivs?.spd ?? rng.int(0, 31),
    spe: overrides?.ivs?.spe ?? rng.int(0, 31),
  };

  // 2. EVs (default 0)
  const evs: Record<StatKey, number> = {
    hp:  overrides?.evs?.hp  ?? 0,
    atk: overrides?.evs?.atk ?? 0,
    def: overrides?.evs?.def ?? 0,
    spa: overrides?.evs?.spa ?? 0,
    spd: overrides?.evs?.spd ?? 0,
    spe: overrides?.evs?.spe ?? 0,
  };

  // 3. Nature
  const randomNature = rng.pick(NATURES);
  const nature = overrides?.nature ?? (randomNature.id as NatureId);

  // 4. Ability slot
  let abilitySlot: 'primary' | 'secondary' | 'hidden';
  if (overrides?.abilitySlot) {
    abilitySlot = overrides.abilitySlot;
  } else if (species.abilities.secondary !== undefined) {
    abilitySlot = rng.chance(0.5) ? 'primary' : 'secondary';
  } else {
    abilitySlot = 'primary';
  }

  // 5. Gender
  let gender: 'male' | 'female' | 'none';
  if (overrides?.gender) {
    gender = overrides.gender;
  } else if (species.genderRatio === -1) {
    gender = 'none';
  } else {
    // 0 = 0/8 female (all male); 8 = 8/8 female (all female); 4 = 4/8 (50% female)
    const roll = rng.int(1, 8);
    gender = roll <= species.genderRatio ? 'female' : 'male';
  }

  // 6. Shiny
  const isShiny = overrides?.isShiny ?? rng.chance(shinyRate);

  // 7. Moveset: up to the last 4 distinct moves at or below the creature's level
  let chosenMoveIds: MoveId[];
  if (overrides?.moves && overrides.moves.length > 0) {
    chosenMoveIds = overrides.moves.slice(0, 4) as MoveId[];
  } else {
    const eligibleMoves = species.learnset
      .filter((entry) => entry.level <= level)
      .map((entry) => entry.moveId);

    // Keep unique in reverse order to get latest
    const uniqueReversed: MoveId[] = [];
    for (let i = eligibleMoves.length - 1; i >= 0; i--) {
      const mid = eligibleMoves[i];
      if (mid !== undefined && !uniqueReversed.includes(mid)) {
        uniqueReversed.push(mid);
      }
      if (uniqueReversed.length === 4) break;
    }
    chosenMoveIds = uniqueReversed.reverse();

    // Fallback if learnset is empty or level 0 has none
    if (chosenMoveIds.length === 0 && species.learnset[0] !== undefined) {
      chosenMoveIds = [species.learnset[0].moveId];
    }
  }

  const moves: CreatureInstanceMove[] = chosenMoveIds.map((moveId) => {
    const moveRes = registry.getMove(moveId);
    const basePp = moveRes.ok ? moveRes.value.pp : 35;
    return {
      moveId,
      pp: basePp,
      maxPp: basePp,
      ppUps: 0,
    };
  });

  // 8. Stats & Current HP
  const maxHp = calcStat(
    species.baseStats.hp,
    ivs.hp,
    evs.hp,
    level,
    1.0,
    true,
    Boolean(species.fixedHp1),
  );

  // 9. EXP
  const exp = expForLevel(species.growthRate, level);

  const instance: CreatureInstance = {
    uid: overrides?.uid ?? generateDeterministicUuid(rng),
    speciesId,
    nickname: overrides?.nickname ?? null,
    level,
    exp,
    nature,
    abilitySlot,
    gender,
    isShiny,
    ivs,
    evs,
    currentHp: maxHp,
    status: null,
    statusCounter: 0,
    moves: moves.length > 0 ? (moves as [CreatureInstanceMove, ...CreatureInstanceMove[]]) : [{
      moveId: 'tackle' as MoveId,
      pp: 35,
      maxPp: 35,
      ppUps: 0,
    }],
    friendship: overrides?.friendship ?? 70,
    heldItemId: overrides?.heldItemId ?? null,
    originalTrainerId: overrides?.originalTrainerId ?? 'OT_PLAYER',
    caughtBallId: overrides?.caughtBallId ?? ('poke_ball' as ItemId),
    metLocationId: overrides?.metLocationId ?? null,
    metLevel: overrides?.metLevel ?? level,
    schemaVersion: 1,
  };

  return ok(instance);
}

// ── Heal fully ────────────────────────────────────────────────────────────────

/**
 * Restores a creature instance to full health: full HP, all move PPs restored
 * to maxPp, and clears any non-volatile status.
 *
 * Never mutates the original instance.
 *
 * @param instance - Creature to heal.
 * @param registry - Game registry.
 */
export function healFully(
  instance: CreatureInstance,
  registry: GameRegistry,
): CreatureInstance {
  const maxStats = calcAllStats(instance, registry);
  const refreshedMoves = instance.moves.map((m) => ({
    ...m,
    pp: m.maxPp,
  }));

  return {
    ...instance,
    currentHp: maxStats.hp,
    status: null,
    statusCounter: 0,
    moves: refreshedMoves as typeof instance.moves,
  };
}

// ── EV gain application ───────────────────────────────────────────────────────

/**
 * Applies EV yields from a defeated opponent to the creature instance,
 * strictly enforcing both the per-stat cap (252) and the total sum cap (510).
 *
 * Never mutates the original instance.
 *
 * @param instance - Receiving creature instance.
 * @param evYield  - EV yield granted by the defeated creature.
 */
export function applyEvGain(
  instance: CreatureInstance,
  evYield: EvYield,
): CreatureInstance {
  const stats: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
  const currentEvs = { ...instance.evs };
  let currentTotal = stats.reduce((sum, s) => sum + currentEvs[s], 0);
  let remainingTotalQuota = Math.max(0, 510 - currentTotal);

  if (remainingTotalQuota === 0) {
    return instance;
  }

  for (const s of stats) {
    const yieldAmount = evYield[s];
    if (yieldAmount === undefined || yieldAmount <= 0) continue;

    const currentVal = currentEvs[s];
    const statQuota = Math.max(0, 252 - currentVal);
    const added = Math.min(yieldAmount, statQuota, remainingTotalQuota);

    currentEvs[s] = currentVal + added;
    remainingTotalQuota -= added;
    currentTotal += added;

    if (remainingTotalQuota <= 0) break;
  }

  return {
    ...instance,
    evs: currentEvs,
  };
}

// ── Learn move ────────────────────────────────────────────────────────────────

/** Errors that can occur when teaching a move to a creature. */
export type LearnMoveError =
  | { readonly code: 'MOVESET_FULL'; readonly currentMoves: readonly MoveId[] }
  | { readonly code: 'INVALID_REPLACE_INDEX'; readonly index: number }
  | { readonly code: 'ALREADY_KNOWN'; readonly moveId: MoveId };

/**
 * Attempts to teach a new move to a creature instance.
 *
 * - If the creature knows fewer than 4 moves, the move is appended.
 * - If the creature already knows 4 moves, `replaceIndex` (0–3) must be specified.
 * - Fails if the creature already knows the move.
 *
 * Never mutates the original instance.
 *
 * @param instance     - Creature instance learning the move.
 * @param move         - Move static data.
 * @param replaceIndex - Index of the move to replace (0–3) if moveset is full.
 */
export function learnMove(
  instance: CreatureInstance,
  move: Move,
  replaceIndex?: number,
): Result<CreatureInstance, LearnMoveError> {
  // Check duplicate
  if (instance.moves.some((m) => m.moveId === move.id)) {
    return err({ code: 'ALREADY_KNOWN', moveId: move.id });
  }

  const newMoveEntry: CreatureInstanceMove = {
    moveId: move.id,
    pp: move.pp,
    maxPp: move.pp,
    ppUps: 0,
  };

  // Case 1: moveset has room (< 4 moves)
  if (instance.moves.length < 4) {
    return ok({
      ...instance,
      moves: [...instance.moves, newMoveEntry] as typeof instance.moves,
    });
  }

  // Case 2: moveset is full (4 moves)
  if (replaceIndex === undefined) {
    return err({
      code: 'MOVESET_FULL',
      currentMoves: instance.moves.map((m) => m.moveId),
    });
  }

  if (replaceIndex < 0 || replaceIndex >= instance.moves.length) {
    return err({ code: 'INVALID_REPLACE_INDEX', index: replaceIndex });
  }

  const updatedMoves = [...instance.moves];
  updatedMoves[replaceIndex] = newMoveEntry;

  return ok({
    ...instance,
    moves: updatedMoves as typeof instance.moves,
  });
}
