import { describe, it, expect } from 'vitest';
import {
  createCreature,
  healFully,
  applyEvGain,
  learnMove,
} from './factory.js';
import { createRng } from '../rng/rng.js';
import { buildRegistry } from '../state/registry.js';
import type { SpeciesId, MoveId, ItemId, NatureId, AbilityId } from '../types/primitives.js';
import type { Move } from '../schemas/move.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';

describe('factory functions', () => {
  const speciesData = {
    id: 'pikachu' as SpeciesId,
    dexNumber: 25,
    name: 'Pikachu',
    types: ['electric'] as const,
    baseStats: { hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 },
    abilities: {
      primary: 'static' as AbilityId,
      hidden: 'lightning_rod' as AbilityId,
    },
    catchRate: 190,
    baseExp: 112,
    growthRate: 'medium_fast' as const,
    genderRatio: 4, // 50% female, 50% male
    evYield: { spe: 2 },
    heightM: 0.4,
    weightKg: 6.0,
    learnset: [
      { level: 1, moveId: 'thunder_shock' as MoveId },
      { level: 1, moveId: 'growl' as MoveId },
      { level: 5, moveId: 'tail_whip' as MoveId },
      { level: 7, moveId: 'quick_attack' as MoveId },
      { level: 10, moveId: 'thunder_wave' as MoveId },
    ],
    evolutions: [
      { to: 'raichu' as SpeciesId, method: { kind: 'item' as const, itemId: 'thunder_stone' as ItemId } },
    ],
    spriteKey: 'pikachu',
    cryKey: 'pikachu',
    spawnTags: ['forest'],
  };

  const movesData: Move[] = [
    { id: 'thunder_shock' as MoveId, name: 'Thunder Shock', type: 'electric', category: 'special', power: 40, accuracy: 100, pp: 30, priority: 0, target: 'single_enemy', flags: [], critStage: 0, effects: [] },
    { id: 'growl' as MoveId, name: 'Growl', type: 'normal', category: 'status', power: null, accuracy: 100, pp: 40, priority: 0, target: 'all_enemies', flags: [], critStage: 0, effects: [] },
    { id: 'tail_whip' as MoveId, name: 'Tail Whip', type: 'normal', category: 'status', power: null, accuracy: 100, pp: 30, priority: 0, target: 'all_enemies', flags: [], critStage: 0, effects: [] },
    { id: 'quick_attack' as MoveId, name: 'Quick Attack', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 30, priority: 1, target: 'single_enemy', flags: ['contact'], critStage: 0, effects: [] },
    { id: 'thunder_wave' as MoveId, name: 'Thunder Wave', type: 'electric', category: 'status', power: null, accuracy: 90, pp: 20, priority: 0, target: 'single_enemy', flags: [], critStage: 0, effects: [] },
    { id: 'iron_tail' as MoveId, name: 'Iron Tail', type: 'steel', category: 'physical', power: 100, accuracy: 75, pp: 15, priority: 0, target: 'single_enemy', flags: ['contact'], critStage: 0, effects: [] },
  ];

  const raichuData = {
    id: 'raichu' as SpeciesId,
    dexNumber: 26,
    name: 'Raichu',
    types: ['electric'] as const,
    baseStats: { hp: 60, atk: 90, def: 55, spa: 90, spd: 80, spe: 110 },
    abilities: { primary: 'static' as AbilityId },
    catchRate: 75,
    baseExp: 218,
    growthRate: 'medium_fast' as const,
    genderRatio: 4,
    evYield: { spe: 3 },
    heightM: 0.8,
    weightKg: 30.0,
    learnset: [],
    evolutions: [],
    spriteKey: 'raichu',
    cryKey: 'raichu',
    spawnTags: [],
  };

  const regRes = buildRegistry({
    species: [speciesData, raichuData],
    moves: movesData,
    abilities: [
      { id: 'static', name: 'Static', description: 'Paralyzes on contact.', hooks: [] },
      { id: 'lightning_rod', name: 'Lightning Rod', description: 'Draws electric.', hooks: [] },
    ],
    items: [
      {
        id: 'thunder_stone',
        name: 'Thunder Stone',
        description: 'Evolves pokemon.',
        pocket: 'misc',
        price: 3000,
        sellPrice: 1500,
        stackLimit: 99,
        usableIn: ['overworld', 'on_creature'],
        consumable: true,
        effect: {
          kind: 'evolution_stone',
        },
      },
    ],
    typeChart: {
      normal: {}, fire: {}, water: {}, grass: {}, electric: {}, ice: {},
      fighting: {}, poison: {}, ground: {}, flying: {}, psychic: {}, bug: {},
      rock: {}, ghost: {}, dragon: {}, dark: {}, steel: {}, fairy: {},
    },
    natures: [
      { id: 'jolly', name: 'Jolly', increased: 'spe', decreased: 'spa' },
      { id: 'adamant', name: 'Adamant', increased: 'atk', decreased: 'spa' },
      { id: 'hardy', name: 'Hardy', increased: null, decreased: null },
    ],
  });
  if (!regRes.ok) throw new Error('Registry failed to build');
  const registry = regRes.value;

  describe('createCreature - determinism & mechanics', () => {
    it('produces identical output for identical seeds', () => {
      const rng1 = createRng(12345);
      const res1 = createCreature({
        speciesId: 'pikachu' as SpeciesId,
        level: 10,
        rng: rng1,
        registry,
      });

      const rng2 = createRng(12345);
      const res2 = createCreature({
        speciesId: 'pikachu' as SpeciesId,
        level: 10,
        rng: rng2,
        registry,
      });

      expect(res1.ok).toBe(true);
      expect(res2.ok).toBe(true);
      if (res1.ok && res2.ok) {
        expect(res1.value).toEqual(res2.value);
        expect(res1.value.uid).toBe(res2.value.uid);
        expect(res1.value.ivs).toEqual(res2.value.ivs);
        expect(res1.value.nature).toBe(res2.value.nature);
      }
    });

    it('populates up to 4 latest moves from learnset at level 10', () => {
      const rng = createRng(999);
      const res = createCreature({
        speciesId: 'pikachu' as SpeciesId,
        level: 10,
        rng,
        registry,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        // Level 10 should have up to 4 latest: growl, tail_whip, quick_attack, thunder_wave
        const moveIds = res.value.moves.map((m) => m.moveId);
        expect(moveIds).toHaveLength(4);
        expect(moveIds).toContain('thunder_wave');
        expect(moveIds).toContain('quick_attack');
        expect(res.value.currentHp).toBeGreaterThan(0);
      }
    });

    it('returns error when species not found', () => {
      const rng = createRng(1);
      const res = createCreature({
        speciesId: 'missing_species' as SpeciesId,
        level: 5,
        rng,
        registry,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('SPECIES_NOT_FOUND');
      }
    });
  });

  describe('applyEvGain - caps and immutability', () => {
    const baseInstance: CreatureInstance = {
      uid: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
      speciesId: 'pikachu' as SpeciesId,
      nickname: null,
      level: 50,
      exp: 125000,
      nature: 'jolly' as NatureId,
      abilitySlot: 'primary',
      gender: 'male',
      isShiny: false,
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      evs: { hp: 250, atk: 0, def: 0, spa: 0, spd: 0, spe: 250 },
      currentHp: 110,
      status: null,
      statusCounter: 0,
      moves: [{ moveId: 'thunder_shock' as MoveId, pp: 30, maxPp: 30, ppUps: 0 }],
      friendship: 70,
      heldItemId: null,
      originalTrainerId: 'OT_1',
      caughtBallId: 'poke_ball' as ItemId,
      metLocationId: null,
      metLevel: 10,
      schemaVersion: 1,
    };

    it('enforces single stat EV cap of 252', () => {
      // Current HP EV is 250. Yield is 3 HP. Max can add is 2 (capping at 252).
      const updated = applyEvGain(baseInstance, { hp: 3 });
      expect(updated.evs.hp).toBe(252);
    });

    it('enforces total EV sum cap of 510', () => {
      // Current total: 250 + 250 = 500. Remaining global quota = 10.
      // Yield asks for 20 Atk. It should only gain 10 Atk to hit exactly 510.
      const updated = applyEvGain(baseInstance, { atk: 20 });
      expect(updated.evs.atk).toBe(10);
      const sum = Object.values(updated.evs).reduce((a, b) => a + b, 0);
      expect(sum).toBe(510);
    });

    it('does not mutate frozen input', () => {
      const frozen = Object.freeze({
        ...baseInstance,
        evs: Object.freeze({ ...baseInstance.evs }),
      });
      expect(() => applyEvGain(frozen, { spe: 3 })).not.toThrow();
    });
  });

  describe('healFully', () => {
    it('restores HP, PP, and clears status', () => {
      const damaged: CreatureInstance = {
        uid: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
        speciesId: 'pikachu' as SpeciesId,
        nickname: null,
        level: 50,
        exp: 125000,
        nature: 'jolly' as NatureId,
        abilitySlot: 'primary',
        gender: 'female',
        isShiny: false,
        ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
        evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        currentHp: 1, // nearly fainted
        status: 'paralysis',
        statusCounter: 2,
        moves: [{ moveId: 'thunder_shock' as MoveId, pp: 0, maxPp: 30, ppUps: 0 }],
        friendship: 70,
        heldItemId: null,
        originalTrainerId: 'OT_1',
        caughtBallId: 'poke_ball' as ItemId,
        metLocationId: null,
        metLevel: 10,
        schemaVersion: 1,
      };

      const healed = healFully(damaged, registry);
      expect(healed.currentHp).toBeGreaterThan(1);
      expect(healed.status).toBeNull();
      expect(healed.statusCounter).toBe(0);
      expect(healed.moves[0]?.pp).toBe(30);
    });
  });

  describe('learnMove', () => {
    const baseInstance: CreatureInstance = {
      uid: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
      speciesId: 'pikachu' as SpeciesId,
      nickname: null,
      level: 10,
      exp: 1000,
      nature: 'hardy' as NatureId,
      abilitySlot: 'primary',
      gender: 'male',
      isShiny: false,
      ivs: { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 },
      evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      currentHp: 25,
      status: null,
      statusCounter: 0,
      moves: [
        { moveId: 'thunder_shock' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
        { moveId: 'growl' as MoveId, pp: 40, maxPp: 40, ppUps: 0 },
      ],
      friendship: 70,
      heldItemId: null,
      originalTrainerId: 'OT_1',
      caughtBallId: 'poke_ball' as ItemId,
      metLocationId: null,
      metLevel: 10,
      schemaVersion: 1,
    };

    const ironTailMove = movesData.find((m) => m.id === 'iron_tail')!;

    it('learns move automatically when moveset has < 4 moves', () => {
      const res = learnMove(baseInstance, ironTailMove);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.moves).toHaveLength(3);
        expect(res.value.moves[2]?.moveId).toBe('iron_tail');
      }
    });

    it('returns error when move is already known', () => {
      const thunderShockMove = movesData.find((m) => m.id === 'thunder_shock')!;
      const res = learnMove(baseInstance, thunderShockMove);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('ALREADY_KNOWN');
      }
    });

    it('returns MOVESET_FULL when creature has 4 moves and no replaceIndex', () => {
      const fourMovesInstance: CreatureInstance = {
        ...baseInstance,
        moves: [
          { moveId: 'thunder_shock' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
          { moveId: 'growl' as MoveId, pp: 40, maxPp: 40, ppUps: 0 },
          { moveId: 'tail_whip' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
          { moveId: 'quick_attack' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
        ],
      };

      const res = learnMove(fourMovesInstance, ironTailMove);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('MOVESET_FULL');
      }
    });

    it('replaces move when replaceIndex is provided on full moveset', () => {
      const fourMovesInstance: CreatureInstance = {
        ...baseInstance,
        moves: [
          { moveId: 'thunder_shock' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
          { moveId: 'growl' as MoveId, pp: 40, maxPp: 40, ppUps: 0 },
          { moveId: 'tail_whip' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
          { moveId: 'quick_attack' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
        ],
      };

      const res = learnMove(fourMovesInstance, ironTailMove, 1);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.moves[1]?.moveId).toBe('iron_tail');
        expect(res.value.moves).toHaveLength(4);
      }
    });

    it('returns INVALID_REPLACE_INDEX when index is out of bounds', () => {
      const fourMovesInstance: CreatureInstance = {
        ...baseInstance,
        moves: [
          { moveId: 'thunder_shock' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
          { moveId: 'growl' as MoveId, pp: 40, maxPp: 40, ppUps: 0 },
          { moveId: 'tail_whip' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
          { moveId: 'quick_attack' as MoveId, pp: 30, maxPp: 30, ppUps: 0 },
        ],
      };

      const res = learnMove(fourMovesInstance, ironTailMove, 5);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_REPLACE_INDEX');
      }
    });
  });
});
