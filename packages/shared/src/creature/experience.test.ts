import { describe, it, expect } from 'vitest';
import {
  expForLevel,
  levelFromExp,
  calcExpGain,
  applyExpGain,
} from './experience.js';
import { buildRegistry } from '../state/registry.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { SpeciesId, NatureId, MoveId, ItemId, AbilityId, CreatureType } from '../types/primitives.js';

describe('expForLevel - growth-rate curve spot checks at levels 1, 50, 100', () => {
  it('Fast growth rate (4n^3 / 5)', () => {
    expect(expForLevel('fast', 1)).toBe(0);
    // 4 * 50^3 / 5 = 4 * 125,000 / 5 = 100,000
    expect(expForLevel('fast', 50)).toBe(100000);
    // 4 * 100^3 / 5 = 800,000
    expect(expForLevel('fast', 100)).toBe(800000);
  });

  it('Medium Fast growth rate (n^3)', () => {
    expect(expForLevel('medium_fast', 1)).toBe(0);
    expect(expForLevel('medium_fast', 50)).toBe(125000);
    expect(expForLevel('medium_fast', 100)).toBe(1000000);
  });

  it('Medium Slow growth rate (1.2n^3 - 15n^2 + 100n - 140)', () => {
    expect(expForLevel('medium_slow', 1)).toBe(0);
    // 1.2 * 125000 - 15 * 2500 + 100 * 50 - 140 = 150000 - 37500 + 5000 - 140 = 117360
    expect(expForLevel('medium_slow', 50)).toBe(117360);
    // 1.2 * 1000000 - 15 * 10000 + 100 * 100 - 140 = 1200000 - 150000 + 10000 - 140 = 1059860
    expect(expForLevel('medium_slow', 100)).toBe(1059860);
  });

  it('Slow growth rate (5n^3 / 4)', () => {
    expect(expForLevel('slow', 1)).toBe(0);
    // 5 * 125000 / 4 = 156,250
    expect(expForLevel('slow', 50)).toBe(156250);
    // 5 * 1000000 / 4 = 1,250,000
    expect(expForLevel('slow', 100)).toBe(1250000);
  });

  it('Erratic growth rate', () => {
    expect(expForLevel('erratic', 1)).toBe(0);
    // Level 50: n^3 * (150 - n) / 100 = 125000 * 100 / 100 = 125000
    expect(expForLevel('erratic', 50)).toBe(125000);
    // Level 100: n^3 * (160 - n) / 100 = 1000000 * 60 / 100 = 600000
    expect(expForLevel('erratic', 100)).toBe(600000);
  });

  it('Fluctuating growth rate', () => {
    expect(expForLevel('fluctuating', 1)).toBe(0);
    // Level 50: n^3 * (floor(n/2) + 32) / 50 = 125000 * (25 + 32) / 50 = 125000 * 57 / 50 = 142500
    expect(expForLevel('fluctuating', 50)).toBe(142500);
    // Level 100: 1000000 * (50 + 32) / 50 = 1000000 * 82 / 50 = 1640000
    expect(expForLevel('fluctuating', 100)).toBe(1640000);
  });
});

describe('levelFromExp', () => {
  it('correctly maps exp back to level', () => {
    expect(levelFromExp('medium_fast', 0)).toBe(1);
    expect(levelFromExp('medium_fast', 124999)).toBe(49);
    expect(levelFromExp('medium_fast', 125000)).toBe(50);
    expect(levelFromExp('medium_fast', 1000000)).toBe(100);
    expect(levelFromExp('medium_fast', 9999999)).toBe(100);
  });
});

describe('calcExpGain', () => {
  const dummySpecies = {
    id: 'pidgey' as SpeciesId,
    dexNumber: 16,
    name: 'Pidgey',
    types: ['normal', 'flying'] as [CreatureType, CreatureType],
    baseStats: { hp: 40, atk: 45, def: 40, spa: 35, spd: 35, spe: 56 },
    abilities: { primary: 'keen_eye' as AbilityId },
    catchRate: 255,
    baseExp: 50,
    growthRate: 'medium_slow' as const,
    genderRatio: 4,
    evYield: { spe: 1 },
    heightM: 0.3,
    weightKg: 1.8,
    learnset: [],
    evolutions: [],
    spriteKey: 'pidgey',
    cryKey: 'pidgey',
    spawnTags: [],
  };

  it('calculates standard wild battle exp', () => {
    // floor( (50 * 10 / 7) * 1 * 1 * 1 ) = floor(71.428) = 71
    const exp = calcExpGain({ defeatedSpecies: dummySpecies, defeatedLevel: 10 });
    expect(exp).toBe(71);
  });

  it('applies 1.5x trainer battle bonus', () => {
    // floor( (50 * 10 / 7) * 1 * 1.5 * 1 ) = floor(107.14) = 107
    const exp = calcExpGain({
      defeatedSpecies: dummySpecies,
      defeatedLevel: 10,
      isTrainerBattle: true,
    });
    expect(exp).toBe(107);
  });

  it('applies 1.5x Lucky Egg bonus and divides among participants', () => {
    // floor( (50 * 10 / 7) * (1/2) * 1 * 1.5 ) = floor(53.57) = 53
    const exp = calcExpGain({
      defeatedSpecies: dummySpecies,
      defeatedLevel: 10,
      participants: 2,
      hasLuckyEgg: true,
    });
    expect(exp).toBe(53);
  });
});

describe('applyExpGain', () => {
  const speciesData = {
    id: 'charmander' as SpeciesId,
    dexNumber: 4,
    name: 'Charmander',
    types: ['fire'] as [CreatureType],
    baseStats: { hp: 39, atk: 52, def: 43, spa: 60, spd: 50, spe: 65 },
    abilities: { primary: 'blaze' as AbilityId },
    catchRate: 45,
    baseExp: 62,
    growthRate: 'medium_slow' as const,
    genderRatio: 1,
    evYield: { spe: 1 },
    heightM: 0.6,
    weightKg: 8.5,
    learnset: [
      { level: 1, moveId: 'scratch' as MoveId },
      { level: 1, moveId: 'growl' as MoveId },
      { level: 4, moveId: 'ember' as MoveId },
      { level: 8, moveId: 'smokescreen' as MoveId },
      { level: 12, moveId: 'dragon_breath' as MoveId },
      { level: 16, moveId: 'fire_fang' as MoveId },
    ],
    evolutions: [
      { to: 'charmeleon' as SpeciesId, method: { kind: 'level' as const, level: 16 } },
    ],
    spriteKey: 'charmander',
    cryKey: 'charmander',
    spawnTags: [],
  };

  const charmeleonData = {
    id: 'charmeleon' as SpeciesId,
    dexNumber: 5,
    name: 'Charmeleon',
    types: ['fire'] as [CreatureType],
    baseStats: { hp: 58, atk: 64, def: 58, spa: 80, spd: 65, spe: 80 },
    abilities: { primary: 'blaze' as AbilityId },
    catchRate: 45,
    baseExp: 142,
    growthRate: 'medium_slow' as const,
    genderRatio: 1,
    evYield: { spe: 1, spa: 1 },
    heightM: 1.1,
    weightKg: 19.0,
    learnset: [],
    evolutions: [],
    spriteKey: 'charmeleon',
    cryKey: 'charmeleon',
    spawnTags: [],
  };

  const regRes = buildRegistry({
    species: [speciesData, charmeleonData],
    moves: [
      { id: 'scratch', name: 'Scratch', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, priority: 0, target: 'single_enemy', flags: ['contact'], critStage: 0, effects: [] },
      { id: 'growl', name: 'Growl', type: 'normal', category: 'status', power: null, accuracy: 100, pp: 40, priority: 0, target: 'all_enemies', flags: ['sound'], critStage: 0, effects: [] },
      { id: 'ember', name: 'Ember', type: 'fire', category: 'special', power: 40, accuracy: 100, pp: 25, priority: 0, target: 'single_enemy', flags: [], critStage: 0, effects: [] },
      { id: 'smokescreen', name: 'Smokescreen', type: 'normal', category: 'status', power: null, accuracy: 100, pp: 20, priority: 0, target: 'single_enemy', flags: [], critStage: 0, effects: [] },
      { id: 'dragon_breath', name: 'Dragon Breath', type: 'dragon', category: 'special', power: 60, accuracy: 100, pp: 20, priority: 0, target: 'single_enemy', flags: [], critStage: 0, effects: [] },
      { id: 'fire_fang', name: 'Fire Fang', type: 'fire', category: 'physical', power: 65, accuracy: 95, pp: 15, priority: 0, target: 'single_enemy', flags: ['contact', 'bite'], critStage: 0, effects: [] },
    ],
    abilities: [{ id: 'blaze', name: 'Blaze', description: 'Powers up fire.', hooks: [] }],
    items: [],
    typeChart: {
      normal: {}, fire: {}, water: {}, grass: {}, electric: {}, ice: {},
      fighting: {}, poison: {}, ground: {}, flying: {}, psychic: {}, bug: {},
      rock: {}, ghost: {}, dragon: {}, dark: {}, steel: {}, fairy: {},
    },
    natures: [{ id: 'hardy', name: 'Hardy', increased: null, decreased: null }],
  });
  if (!regRes.ok) throw new Error('Registry failed to build');
  const registry = regRes.value;

  const baseInstance: CreatureInstance = {
    uid: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
    speciesId: 'charmander' as SpeciesId,
    nickname: null,
    level: 1,
    exp: 0,
    nature: 'hardy' as NatureId,
    abilitySlot: 'primary',
    gender: 'male',
    isShiny: false,
    ivs: { hp: 20, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    currentHp: 12,
    status: null,
    statusCounter: 0,
    moves: [{ moveId: 'scratch' as MoveId, pp: 35, maxPp: 35, ppUps: 0 }],
    friendship: 70,
    heldItemId: null,
    originalTrainerId: 'OT_1',
    caughtBallId: 'poke_ball' as ItemId,
    metLocationId: null,
    metLevel: 1,
    schemaVersion: 1,
  };

  it('awards exp without leveling up when threshold not met', () => {
    const res = applyExpGain(baseInstance, 5, registry);
    expect(res.levelsGained).toBe(0);
    expect(res.instance.level).toBe(1);
    expect(res.instance.exp).toBe(5);
    expect(res.newMovesAvailable).toEqual([]);
    expect(res.evolutionAvailable).toBeNull();
  });

  it('levels up, unlocks new learnset moves, adjusts HP, and triggers evolution', () => {
    // Level 16 for medium_slow is roughly 16^3 * 1.2 - 15*16^2 + 100*16 - 140 = 4915.2 - 3840 + 1600 - 140 = 2535
    const expFor16 = expForLevel('medium_slow', 16);
    const res = applyExpGain(baseInstance, expFor16, registry);

    expect(res.levelsGained).toBe(15);
    expect(res.instance.level).toBe(16);
    expect(res.instance.exp).toBe(expFor16);
    expect(res.instance.currentHp).toBeGreaterThan(baseInstance.currentHp);
    // Unlocked moves from level 4, 8, 12, 16
    expect(res.newMovesAvailable).toEqual(['ember', 'smokescreen', 'dragon_breath', 'fire_fang']);
    // Level 16 unlocks Charmeleon evolution
    expect(res.evolutionAvailable).toBe('charmeleon');
  });

  it('enforces immutability on frozen input', () => {
    const frozen = Object.freeze({
      ...baseInstance,
      ivs: Object.freeze({ ...baseInstance.ivs }),
      evs: Object.freeze({ ...baseInstance.evs }),
      moves: Object.freeze([...baseInstance.moves]),
    });

    expect(() => applyExpGain(frozen, 100, registry)).not.toThrow();
  });
});
