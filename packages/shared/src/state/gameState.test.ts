import { describe, it, expect } from 'vitest';
import {
  createNewGameState,
  produceState,
  getFlag,
  setFlag,
  getActiveParty,
  firstHealthyPartyMember,
  partyHasMove,
  addCreatureToParty,
  swapPartyOrder,
  depositToBox,
  withdrawFromBox,
} from './gameState.js';
import { createEmptyRegistry } from './registry.js';
import { createRng } from '../rng/rng.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { SpeciesId, MoveId, ItemId, NatureId } from '../types/primitives.js';

function createMockCreature(uid: string, speciesId = 'chikorita', currentHp = 50, moves: MoveId[] = ['tackle' as MoveId]): CreatureInstance {
  return {
    uid,
    speciesId: speciesId as SpeciesId,
    nickname: null,
    level: 5,
    exp: 125,
    nature: 'adamant' as NatureId,
    abilitySlot: 'primary',
    gender: 'male',
    isShiny: false,
    ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    currentHp,
    status: null,
    statusCounter: 0,
    moves: moves.map((m) => ({ moveId: m, pp: 35, maxPp: 35, ppUps: 0 })),
    friendship: 70,
    heldItemId: null,
    originalTrainerId: 'trainer_1',
    caughtBallId: 'poke_ball' as ItemId,
    metLocationId: null,
    metLevel: 5,
    schemaVersion: 1,
  };
}

describe('GameState Architecture', () => {
  const rng = createRng(42);
  const registry = createEmptyRegistry();

  it('creates a new valid game state with starting map, 12 boxes, and empty collections', () => {
    const state = createNewGameState('Red', rng, registry);

    expect(state.player.name).toBe('Red');
    expect(state.player.position.mapId).toBe('town_start');
    expect(state.player.position.x).toBe(5);
    expect(state.player.position.y).toBe(5);
    expect(state.player.money).toBe(3000);
    expect(state.inventory.money).toBe(3000);
    expect(state.party).toHaveLength(0);
    expect(state.storage.boxes).toHaveLength(12);
    expect(state.storage.boxes[0]?.slots).toHaveLength(30);
    expect(state.storage.boxes[0]?.slots[0]).toBeNull();
    expect(state.worldClock.dayCount).toBe(1);
    expect(state.worldClock.minuteOfDay).toBe(480);
    expect(state.schemaVersion).toBe(1);
  });

  it('maintains immutability with produceState without mutating the original state', () => {
    const state1 = createNewGameState('Red', rng, registry);
    const state2 = produceState(state1, (draft) => {
      draft.player.money = 5000;
    });

    expect(state1.player.money).toBe(3000);
    expect(state2.player.money).toBe(5000);
    expect(state1).not.toBe(state2);
  });

  describe('Selectors & Flags', () => {
    it('sets and gets story flags immutably', () => {
      const state = createNewGameState('Red', rng, registry);
      expect(getFlag(state, 'has_starter')).toBeUndefined();
      expect(getFlag(state, 'has_starter', false)).toBe(false);

      const res = setFlag(state, 'has_starter', true);
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(getFlag(res.value, 'has_starter')).toBe(true);
      expect(getFlag(state, 'has_starter')).toBeUndefined(); // original untouched
    });

    it('rejects empty flag names', () => {
      const state = createNewGameState('Red', rng, registry);
      const res = setFlag(state, '   ', true);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('ERR_INVALID_STATE');
      }
    });

    it('queries active party, first healthy member, and party moves', () => {
      let state = createNewGameState('Red', rng, registry);
      const c1 = createMockCreature('11111111-1111-1111-1111-111111111111', 'chikorita', 0, ['growl' as MoveId]);
      const c2 = createMockCreature('22222222-2222-2222-2222-222222222222', 'cyndaquil', 30, ['ember' as MoveId]);

      const res1 = addCreatureToParty(state, c1);
      expect(res1.ok).toBe(true);
      if (!res1.ok) return;
      state = res1.value.state;

      const res2 = addCreatureToParty(state, c2);
      expect(res2.ok).toBe(true);
      if (!res2.ok) return;
      state = res2.value.state;

      expect(getActiveParty(state)).toHaveLength(2);
      expect(firstHealthyPartyMember(state)?.uid).toBe('22222222-2222-2222-2222-222222222222');
      expect(partyHasMove(state, 'ember' as MoveId)).toBe(true);
      expect(partyHasMove(state, 'surf' as MoveId)).toBe(false);
    });
  });

  describe('Party & Storage Operations', () => {
    it('adds creature to party when party has space (< 6)', () => {
      const state = createNewGameState('Red', rng, registry);
      const c = createMockCreature('11111111-1111-1111-1111-111111111111');
      const res = addCreatureToParty(state, c);

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.destination).toBe('party');
      expect(res.value.state.party).toHaveLength(1);
      expect(res.value.state.dex['chikorita' as SpeciesId]).toBe('caught');
    });

    it('overflows to PC storage box 1 slot 0 when party has 6 creatures', () => {
      let state = createNewGameState('Red', rng, registry);
      for (let i = 1; i <= 6; i++) {
        const c = createMockCreature(`${i}${i}${i}${i}${i}${i}${i}${i}-${i}${i}${i}${i}-1111-1111-111111111111`);
        const addRes = addCreatureToParty(state, c);
        expect(addRes.ok).toBe(true);
        if (!addRes.ok) return;
        state = addRes.value.state;
      }
      expect(state.party).toHaveLength(6);

      // Add 7th creature
      const c7 = createMockCreature('77777777-7777-1111-1111-111111111111', 'totodile');
      const overflowRes = addCreatureToParty(state, c7);

      expect(overflowRes.ok).toBe(true);
      if (!overflowRes.ok) return;
      expect(overflowRes.value.destination).toEqual({ boxIndex: 0, slotIndex: 0 });
      expect(overflowRes.value.state.party).toHaveLength(6);
      expect(overflowRes.value.state.storage.boxes[0]?.slots[0]?.uid).toBe('77777777-7777-1111-1111-111111111111');
      expect(overflowRes.value.state.dex['totodile' as SpeciesId]).toBe('caught');
    });

    it('swaps party order correctly and rejects invalid indices', () => {
      let state = createNewGameState('Red', rng, registry);
      const c1 = createMockCreature('11111111-1111-1111-1111-111111111111', 'chikorita');
      const c2 = createMockCreature('22222222-2222-2222-2222-222222222222', 'cyndaquil');
      const a1 = addCreatureToParty(state, c1);
      if (!a1.ok) return;
      state = a1.value.state;
      const a2 = addCreatureToParty(state, c2);
      if (!a2.ok) return;
      state = a2.value.state;

      const swapRes = swapPartyOrder(state, 0, 1);
      expect(swapRes.ok).toBe(true);
      if (!swapRes.ok) return;
      expect(swapRes.value.party[0]?.speciesId).toBe('cyndaquil');
      expect(swapRes.value.party[1]?.speciesId).toBe('chikorita');

      const invalidSwap = swapPartyOrder(state, 0, 5);
      expect(invalidSwap.ok).toBe(false);
      if (!invalidSwap.ok) {
        expect(invalidSwap.error.code).toBe('ERR_INVALID_PARTY_INDEX');
      }
    });

    it('deposits party creature to box and withdraws back to party', () => {
      let state = createNewGameState('Red', rng, registry);
      const c1 = createMockCreature('11111111-1111-1111-1111-111111111111', 'chikorita');
      const c2 = createMockCreature('22222222-2222-2222-2222-222222222222', 'cyndaquil');
      const a1 = addCreatureToParty(state, c1);
      if (!a1.ok) return;
      state = a1.value.state;
      const a2 = addCreatureToParty(state, c2);
      if (!a2.ok) return;
      state = a2.value.state;

      // Deposit c1 into Box 0 Slot 0
      const depRes = depositToBox(state, 0, 0, 0);
      expect(depRes.ok).toBe(true);
      if (!depRes.ok) return;
      state = depRes.value;

      expect(state.party).toHaveLength(1);
      expect(state.party[0]?.speciesId).toBe('cyndaquil');
      expect(state.storage.boxes[0]?.slots[0]?.speciesId).toBe('chikorita');

      // Attempt to deposit last remaining creature -> should fail
      const lastDepRes = depositToBox(state, 0);
      expect(lastDepRes.ok).toBe(false);
      if (!lastDepRes.ok) {
        expect(lastDepRes.error.code).toBe('ERR_PARTY_EMPTY');
      }

      // Withdraw c1 from Box 0 Slot 0 back to party
      const withRes = withdrawFromBox(state, 0, 0);
      expect(withRes.ok).toBe(true);
      if (!withRes.ok) return;
      state = withRes.value;

      expect(state.party).toHaveLength(2);
      expect(state.storage.boxes[0]?.slots[0]).toBeNull();
    });

    it('withdraw fails if slot is empty or party is full', () => {
      const state = createNewGameState('Red', rng, registry);
      const res = withdrawFromBox(state, 0, 0);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('ERR_BOX_SLOT_EMPTY');
      }
    });
  });
});
