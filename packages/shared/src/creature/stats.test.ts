import { describe, it, expect } from 'vitest';
import { calcStat, calcAllStats, getStatStageMultiplier } from './stats.js';
import { buildRegistry } from '../state/registry.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { SpeciesId, NatureId, MoveId, ItemId } from '../types/primitives.js';

describe('calcStat - known reference values', () => {
  /**
   * Reference 1: Level 100 Mew
   * - Base stats: 100 across the board
   * - IV: 31, EV: 252, Nature: neutral (1.0)
   * - Expected HP formula: floor((2 * 100 + 31 + floor(252 / 4)) * 100 / 100) + 100 + 10
   *   = floor(294 * 1) + 110 = 404 HP
   * - Expected Attack formula: floor((floor((2 * 100 + 31 + floor(252 / 4)) * 100 / 100) + 5) * 1.0)
   *   = floor((294 + 5) * 1.0) = 299 Attack
   */
  it('calculates Reference 1 (Level 100 Mew: HP 404, Atk 299)', () => {
    const hp = calcStat(100, 31, 252, 100, 1.0, true);
    const atk = calcStat(100, 31, 252, 100, 1.0, false);
    expect(hp).toBe(404);
    expect(atk).toBe(299);
  });

  /**
   * Reference 2: Level 50 Garchomp with positive (+10%) Attack nature (e.g. Adamant)
   * - Base Attack: 130 (or let's check standard Garchomp: Base 130 Attack)
   *   Formula: floor(2 * 130 + 31 + floor(252 / 4)) * 50 / 100
   *   = floor((260 + 31 + 63) * 50 / 100) = floor(354 * 0.5) = 177
   *   stat = floor((177 + 5) * 1.1) = floor(182 * 1.1) = floor(200.2) = 200
   *
   * Let's also check Base 102 (Garchomp Speed):
   *   floor(2 * 102 + 31 + 63) * 50 / 100 = floor(298 * 0.5) = 149
   *   with neutral nature (1.0): floor((149 + 5) * 1.0) = 154
   *   with positive nature (1.1): floor((149 + 5) * 1.1) = floor(169.4) = 169
   */
  it('calculates Reference 2 (Level 50 Garchomp: Base 102 with +10% nature yields 169, Base 130 with +10% yields 200)', () => {
    const atk200 = calcStat(130, 31, 252, 50, 1.1, false);
    const spe169 = calcStat(102, 31, 252, 50, 1.1, false);
    expect(atk200).toBe(200);
    expect(spe169).toBe(169);
  });

  /**
   * Reference 3: Shedinja rule (fixedHp1)
   * - Species has fixedHp1: true.
   * - Regardless of level (even 100), IVs (31), or EVs (252), HP is always strictly 1.
   */
  it('calculates Reference 3 (Shedinja rule: fixedHp1 always returns 1 HP)', () => {
    const shedinjaHp = calcStat(1, 31, 252, 100, 1.0, true, true);
    expect(shedinjaHp).toBe(1);
    const shedinjaLowLevel = calcStat(1, 0, 0, 1, 1.0, true, true);
    expect(shedinjaLowLevel).toBe(1);
  });
});

describe('getStatStageMultiplier', () => {
  it('computes main stat stage multipliers accurately from -6 to +6', () => {
    expect(getStatStageMultiplier(0, 'main')).toBe(1);
    expect(getStatStageMultiplier(1, 'main')).toBe(1.5);
    expect(getStatStageMultiplier(2, 'main')).toBe(2);
    expect(getStatStageMultiplier(6, 'main')).toBe(4);
    expect(getStatStageMultiplier(-1, 'main')).toBeCloseTo(2 / 3);
    expect(getStatStageMultiplier(-2, 'main')).toBe(0.5);
    expect(getStatStageMultiplier(-6, 'main')).toBe(0.25);
  });

  it('computes accuracy/evasion stage multipliers accurately from -6 to +6', () => {
    expect(getStatStageMultiplier(0, 'accuracy')).toBe(1);
    expect(getStatStageMultiplier(1, 'accuracy')).toBeCloseTo(4 / 3);
    expect(getStatStageMultiplier(6, 'accuracy')).toBe(3);
    expect(getStatStageMultiplier(-1, 'accuracy')).toBe(0.75);
    expect(getStatStageMultiplier(-6, 'accuracy')).toBeCloseTo(1 / 3);
  });
});

describe('calcAllStats', () => {
  const registryBundle = {
    species: [
      {
        id: 'mew',
        dexNumber: 151,
        name: 'Mew',
        types: ['psychic'],
        baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
        abilities: { primary: 'synchronize' },
        catchRate: 45,
        baseExp: 270,
        growthRate: 'medium_slow',
        genderRatio: -1,
        evYield: { hp: 3 },
        heightM: 0.4,
        weightKg: 4.0,
        learnset: [{ level: 1, moveId: 'pound' }],
        evolutions: [],
        spriteKey: 'mew',
        cryKey: 'mew',
        spawnTags: [],
      },
    ],
    moves: [
      {
        id: 'pound',
        name: 'Pound',
        type: 'normal',
        category: 'physical',
        power: 40,
        accuracy: 100,
        pp: 35,
        priority: 0,
        target: 'single_enemy',
        flags: ['contact'],
        critStage: 0,
        effects: [],
      },
    ],
    abilities: [
      { id: 'synchronize', name: 'Synchronize', description: 'Passes status.', hooks: [] },
    ],
    items: [],
    typeChart: {
      normal: {}, fire: {}, water: {}, grass: {}, electric: {}, ice: {},
      fighting: {}, poison: {}, ground: {}, flying: {}, psychic: {}, bug: {},
      rock: {}, ghost: {}, dragon: {}, dark: {}, steel: {}, fairy: {},
    },
    natures: [
      { id: 'hardy', name: 'Hardy', increased: null, decreased: null },
      { id: 'adamant', name: 'Adamant', increased: 'atk', decreased: 'spa' },
    ],
  };

  const regRes = buildRegistry(registryBundle);
  if (!regRes.ok) throw new Error('Registry failed to build');
  const registry = regRes.value;

  it('calculates all 6 stats for a creature instance', () => {
    const instance: CreatureInstance = {
      uid: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
      speciesId: 'mew' as SpeciesId,
      nickname: null,
      level: 100,
      exp: 1059860,
      nature: 'adamant' as NatureId,
      abilitySlot: 'primary',
      gender: 'none',
      isShiny: false,
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      evs: { hp: 252, atk: 252, def: 0, spa: 0, spd: 4, spe: 0 },
      currentHp: 404,
      status: null,
      statusCounter: 0,
      moves: [{ moveId: 'pound' as MoveId, pp: 35, maxPp: 35, ppUps: 0 }],
      friendship: 70,
      heldItemId: null,
      originalTrainerId: 'OT_1',
      caughtBallId: 'poke_ball' as ItemId,
      metLocationId: null,
      metLevel: 100,
      schemaVersion: 1,
    };

    const stats = calcAllStats(instance, registry);
    expect(stats.hp).toBe(404);
    // Atk with 31 IV, 252 EV, +10% nature: floor((294 + 5) * 1.1) = floor(328.9) = 328
    expect(stats.atk).toBe(328);
    // SpA with 31 IV, 0 EV, -10% nature: floor((231 + 5) * 0.9) = floor(236 * 0.9) = floor(212.4) = 212
    expect(stats.spa).toBe(212);
  });
});
