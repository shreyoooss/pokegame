import { describe, it, expect } from 'vitest';
import { useItem } from './useItem.js';
import { createRng } from '../rng/rng.js';
import { buildRegistry } from '../state/registry.js';
import type { Item } from '../schemas/item.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { SpeciesId, MoveId, ItemId, NatureId, AbilityId } from '../types/primitives.js';

describe('useItem pure function', () => {
  const rng = createRng(42);

  const speciesList = [
    {
      id: 'growlithe' as SpeciesId,
      dexNumber: 58,
      name: 'Growlithe',
      types: ['fire'] as const,
      baseStats: { hp: 55, atk: 70, def: 45, spa: 70, spd: 50, spe: 60 },
      abilities: { primary: 'intimidate' as AbilityId },
      catchRate: 190,
      baseExp: 70,
      growthRate: 'slow' as const,
      genderRatio: 2,
      evYield: { atk: 1 },
      heightM: 0.7,
      weightKg: 19.0,
      learnset: [
        { level: 1, moveId: 'bite' as MoveId },
        { level: 6, moveId: 'ember' as MoveId },
      ],
      evolutions: [
        { to: 'arcanine' as SpeciesId, method: { kind: 'item' as const, itemId: 'fire_stone' as ItemId } },
      ],
      spriteKey: 'growlithe',
      cryKey: 'growlithe',
      spawnTags: [],
    },
    {
      id: 'arcanine' as SpeciesId,
      dexNumber: 59,
      name: 'Arcanine',
      types: ['fire'] as const,
      baseStats: { hp: 90, atk: 110, def: 80, spa: 100, spd: 80, spe: 95 },
      abilities: { primary: 'intimidate' as AbilityId },
      catchRate: 75,
      baseExp: 194,
      growthRate: 'slow' as const,
      genderRatio: 2,
      evYield: { atk: 2 },
      heightM: 1.9,
      weightKg: 155.0,
      learnset: [],
      evolutions: [],
      spriteKey: 'arcanine',
      cryKey: 'arcanine',
      spawnTags: [],
    },
  ];

  const itemsList: Item[] = [
    {
      id: 'potion' as ItemId,
      name: 'Potion',
      description: 'Restores 20 HP.',
      pocket: 'medicine',
      price: 200,
      sellPrice: 100,
      stackLimit: 99,
      usableIn: ['overworld', 'battle', 'on_creature'],
      consumable: true,
      effect: { kind: 'heal_hp', amount: 20 },
    },
    {
      id: 'antidote' as ItemId,
      name: 'Antidote',
      description: 'Cures poison.',
      pocket: 'medicine',
      price: 100,
      sellPrice: 50,
      stackLimit: 99,
      usableIn: ['overworld', 'battle', 'on_creature'],
      consumable: true,
      effect: { kind: 'cure_status', statuses: ['poison', 'toxic'] },
    },
    {
      id: 'revive' as ItemId,
      name: 'Revive',
      description: 'Revives fainted creature.',
      pocket: 'medicine',
      price: 1500,
      sellPrice: 750,
      stackLimit: 99,
      usableIn: ['overworld', 'battle', 'on_creature'],
      consumable: true,
      effect: { kind: 'revive', fractionOfMax: 0.5 },
    },
    {
      id: 'ether' as ItemId,
      name: 'Ether',
      description: 'Restores 10 PP.',
      pocket: 'medicine',
      price: 1200,
      sellPrice: 600,
      stackLimit: 99,
      usableIn: ['overworld', 'battle', 'on_creature'],
      consumable: true,
      effect: { kind: 'restore_pp', amount: 10, scope: 'one_move' },
    },
    {
      id: 'max_elixir' as ItemId,
      name: 'Max Elixir',
      description: 'Restores all PP to all moves.',
      pocket: 'medicine',
      price: 4500,
      sellPrice: 2250,
      stackLimit: 99,
      usableIn: ['overworld', 'battle', 'on_creature'],
      consumable: true,
      effect: { kind: 'restore_pp', amount: 'all', scope: 'all_moves' },
    },
    {
      id: 'protein' as ItemId,
      name: 'Protein',
      description: 'Increases Atk EVs by 10.',
      pocket: 'medicine',
      price: 9800,
      sellPrice: 4900,
      stackLimit: 99,
      usableIn: ['overworld', 'on_creature'],
      consumable: true,
      effect: { kind: 'ev_vitamin', stat: 'atk' },
    },
    {
      id: 'fire_stone' as ItemId,
      name: 'Fire Stone',
      description: 'Evolves certain Pokémon.',
      pocket: 'misc',
      price: 3000,
      sellPrice: 1500,
      stackLimit: 99,
      usableIn: ['overworld', 'on_creature'],
      consumable: true,
      effect: { kind: 'evolution_stone' },
    },
    {
      id: 'poke_ball' as ItemId,
      name: 'Poké Ball',
      description: 'Catches creatures.',
      pocket: 'catching',
      price: 200,
      sellPrice: 100,
      stackLimit: 99,
      usableIn: ['battle'],
      consumable: true,
      effect: { kind: 'catch_ball', catchMultiplier: 1.0 },
    },
    {
      id: 'bicycle' as ItemId,
      name: 'Bicycle',
      description: 'Ride faster.',
      pocket: 'key',
      price: 0,
      sellPrice: 0,
      stackLimit: 1,
      usableIn: ['overworld'],
      consumable: false,
      effect: { kind: 'key_item', flagId: 'has_bicycle' },
    },
    {
      id: 'x_attack' as ItemId,
      name: 'X Attack',
      description: 'Boosts attack stage.',
      pocket: 'battle',
      price: 500,
      sellPrice: 250,
      stackLimit: 99,
      usableIn: ['battle'],
      consumable: true,
      effect: { kind: 'stat_boost_battle', stat: 'atk', stages: 2 },
    },
  ];

  const regRes = buildRegistry({
    species: speciesList,
    moves: [
      { id: 'bite', name: 'Bite', type: 'dark', category: 'physical', power: 60, accuracy: 100, pp: 25, priority: 0, target: 'single_enemy', flags: ['contact', 'bite'], critStage: 0, effects: [] },
      { id: 'ember', name: 'Ember', type: 'fire', category: 'special', power: 40, accuracy: 100, pp: 25, priority: 0, target: 'single_enemy', flags: [], critStage: 0, effects: [] },
    ],
    abilities: [
      { id: 'intimidate', name: 'Intimidate', description: 'Lowers foe attack.', hooks: [] },
    ],
    items: itemsList,
    typeChart: {
      normal: {}, fire: {}, water: {}, grass: {}, electric: {}, ice: {},
      fighting: {}, poison: {}, ground: {}, flying: {}, psychic: {}, bug: {},
      rock: {}, ghost: {}, dragon: {}, dark: {}, steel: {}, fairy: {},
    },
    natures: [{ id: 'adamant', name: 'Adamant', increased: 'atk', decreased: 'spa' }],
  });
  if (!regRes.ok) throw new Error('Registry failed to build');
  const registry = regRes.value;

  const baseCreature: CreatureInstance = {
    uid: 'c56a4180-65aa-42ec-a945-5fd21dec0538',
    speciesId: 'growlithe' as SpeciesId,
    nickname: 'Puppy',
    level: 20,
    exp: 8000,
    nature: 'adamant' as NatureId,
    abilitySlot: 'primary',
    gender: 'male',
    isShiny: false,
    ivs: { hp: 20, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    currentHp: 50,
    status: null,
    statusCounter: 0,
    moves: [
      { moveId: 'bite' as MoveId, pp: 25, maxPp: 25, ppUps: 0 },
      { moveId: 'ember' as MoveId, pp: 25, maxPp: 25, ppUps: 0 },
    ],
    friendship: 70,
    heldItemId: null,
    originalTrainerId: 'OT_1',
    caughtBallId: 'poke_ball' as ItemId,
    metLocationId: null,
    metLevel: 5,
    schemaVersion: 1,
  };

  describe('heal_hp (Potion)', () => {
    const potion = itemsList.find((i) => i.id === 'potion')!;

    it('heals damage on creature', () => {
      const damaged = { ...baseCreature, currentHp: 20 };
      const res = useItem({
        item: potion,
        target: damaged,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.updatedTarget?.currentHp).toBe(40);
        expect(res.value.consumed).toBe(true);
      }
    });

    it('fails with NO_EFFECT if target is already at full HP', () => {
      // Base stats at level 20 for Growlithe HP is around 54
      const fullHpCreature = { ...baseCreature, currentHp: 100 }; // above or at max
      const res = useItem({
        item: potion,
        target: fullHpCreature,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NO_EFFECT');
      }
    });

    it('fails with INVALID_TARGET if creature has fainted', () => {
      const fainted = { ...baseCreature, currentHp: 0 };
      const res = useItem({
        item: potion,
        target: fainted,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_TARGET');
      }
    });
  });

  describe('cure_status (Antidote)', () => {
    const antidote = itemsList.find((i) => i.id === 'antidote')!;

    it('cures poison', () => {
      const poisoned: CreatureInstance = { ...baseCreature, status: 'poison' };
      const res = useItem({
        item: antidote,
        target: poisoned,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.updatedTarget?.status).toBeNull();
      }
    });

    it('fails with NO_EFFECT if target has no status', () => {
      const healthy: CreatureInstance = { ...baseCreature, status: null };
      const res = useItem({
        item: antidote,
        target: healthy,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NO_EFFECT');
      }
    });

    it('fails with NO_EFFECT if target has a different status (e.g. paralysis)', () => {
      const paralyzed: CreatureInstance = { ...baseCreature, status: 'paralysis' };
      const res = useItem({
        item: antidote,
        target: paralyzed,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NO_EFFECT');
      }
    });
  });

  describe('revive', () => {
    const revive = itemsList.find((i) => i.id === 'revive')!;

    it('revives a fainted creature to half HP', () => {
      const fainted = { ...baseCreature, currentHp: 0, status: 'paralysis' as const };
      const res = useItem({
        item: revive,
        target: fainted,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.updatedTarget?.currentHp).toBeGreaterThan(0);
        expect(res.value.updatedTarget?.status).toBeNull();
      }
    });

    it('fails with INVALID_TARGET if creature is healthy', () => {
      const healthy = { ...baseCreature, currentHp: 30 };
      const res = useItem({
        item: revive,
        target: healthy,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_TARGET');
      }
    });
  });

  describe('restore_pp (Ether & Max Elixir)', () => {
    const ether = itemsList.find((i) => i.id === 'ether')!;
    const maxElixir = itemsList.find((i) => i.id === 'max_elixir')!;

    it('restores PP for a single move with Ether', () => {
      const depleted: CreatureInstance = {
        ...baseCreature,
        moves: [
          { moveId: 'bite' as MoveId, pp: 5, maxPp: 25, ppUps: 0 },
          { moveId: 'ember' as MoveId, pp: 25, maxPp: 25, ppUps: 0 },
        ],
      };

      const res = useItem({
        item: ether,
        target: depleted,
        targetMoveIndex: 0,
        context: 'battle',
        registry,
        rng,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.updatedTarget?.moves[0]?.pp).toBe(15);
      }
    });

    it('fails single-move restore with NO_EFFECT if that move already has max PP', () => {
      const fullPp: CreatureInstance = { ...baseCreature };
      const res = useItem({
        item: ether,
        target: fullPp,
        targetMoveIndex: 0,
        context: 'battle',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NO_EFFECT');
      }
    });

    it('fails with INVALID_TARGET if targetMoveIndex is out of range', () => {
      const res = useItem({
        item: ether,
        target: baseCreature,
        targetMoveIndex: 99,
        context: 'battle',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_TARGET');
      }
    });

    it('restores all PP to all moves with Max Elixir', () => {
      const depleted: CreatureInstance = {
        ...baseCreature,
        moves: [
          { moveId: 'bite' as MoveId, pp: 0, maxPp: 25, ppUps: 0 },
          { moveId: 'ember' as MoveId, pp: 10, maxPp: 25, ppUps: 0 },
        ],
      };

      const res = useItem({
        item: maxElixir,
        target: depleted,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.updatedTarget?.moves[0]?.pp).toBe(25);
        expect(res.value.updatedTarget?.moves[1]?.pp).toBe(25);
      }
    });
  });

  describe('ev_vitamin (Protein)', () => {
    const protein = itemsList.find((i) => i.id === 'protein')!;

    it('grants 10 EVs to specified stat', () => {
      const res = useItem({
        item: protein,
        target: baseCreature,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.updatedTarget?.evs.atk).toBe(10);
      }
    });

    it('fails with NO_EFFECT if stat is already at 252 EVs', () => {
      const maxAtkCreature: CreatureInstance = {
        ...baseCreature,
        evs: { ...baseCreature.evs, atk: 252 },
      };
      const res = useItem({
        item: protein,
        target: maxAtkCreature,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NO_EFFECT');
      }
    });
  });

  describe('evolution_stone (Fire Stone)', () => {
    const fireStone = itemsList.find((i) => i.id === 'fire_stone')!;

    it('returns evolveTo Arcanine for Growlithe', () => {
      const res = useItem({
        item: fireStone,
        target: baseCreature,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.evolveTo).toBe('arcanine');
        expect(res.value.consumed).toBe(true);
      }
    });
  });

  describe('Context errors (NOT_USABLE_HERE)', () => {
    it('rejects Poké Ball used in overworld', () => {
      const ball = itemsList.find((i) => i.id === 'poke_ball')!;
      const res = useItem({
        item: ball,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NOT_USABLE_HERE');
      }
    });

    it('rejects Bicycle used in battle', () => {
      const bike = itemsList.find((i) => i.id === 'bicycle')!;
      const res = useItem({
        item: bike,
        context: 'battle',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NOT_USABLE_HERE');
      }
    });

    it('rejects on_creature item with no target', () => {
      const potion = itemsList.find((i) => i.id === 'potion')!;
      const res = useItem({
        item: potion,
        context: 'overworld',
        registry,
        rng,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('NOT_USABLE_HERE');
      }
    });
  });
});
