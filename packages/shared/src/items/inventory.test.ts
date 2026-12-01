import { describe, it, expect } from 'vitest';
import {
  createEmptyInventory,
  addItem,
  removeItem,
  hasItem,
  countItem,
  canAfford,
  spendMoney,
  addMoney,
  sortPocket,
} from './inventory.js';
import { buildRegistry } from '../state/registry.js';
import type { ItemId } from '../types/primitives.js';
import type { Item } from '../schemas/item.js';

describe('Inventory model & pure functions', () => {
  const itemsData: Item[] = [
    {
      id: 'potion' as ItemId,
      name: 'Potion',
      description: 'Heals 20 HP.',
      pocket: 'medicine',
      price: 200,
      sellPrice: 100,
      stackLimit: 5, // small limit to test stack overflow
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
      effect: { kind: 'cure_status', statuses: ['poison'] },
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
  ];

  const regRes = buildRegistry({
    species: [],
    moves: [],
    abilities: [],
    items: itemsData,
    typeChart: {
      normal: {}, fire: {}, water: {}, grass: {}, electric: {}, ice: {},
      fighting: {}, poison: {}, ground: {}, flying: {}, psychic: {}, bug: {},
      rock: {}, ghost: {}, dragon: {}, dark: {}, steel: {}, fairy: {},
    },
    natures: [],
  });
  if (!regRes.ok) throw new Error('Registry failed to build');
  const registry = regRes.value;

  describe('createEmptyInventory', () => {
    it('creates an empty inventory with all pockets and 0 money', () => {
      const inv = createEmptyInventory();
      expect(inv.money).toBe(0);
      expect(inv.pockets.medicine).toHaveLength(0);
      expect(inv.pockets.key).toHaveLength(0);
      expect(inv.schemaVersion).toBe(1);
    });
  });

  describe('addItem', () => {
    it('adds items into the correct pocket', () => {
      const inv0 = createEmptyInventory();
      const res = addItem(inv0, 'potion' as ItemId, 3, registry);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.pockets.medicine).toHaveLength(1);
        expect(res.value.pockets.medicine[0]?.qty).toBe(3);
        expect(countItem(res.value, 'potion' as ItemId)).toBe(3);
      }
    });

    it('splits into multiple stacks when exceeding stackLimit (stackLimit = 5)', () => {
      const inv0 = createEmptyInventory();
      // Add 12 potions with stackLimit 5 -> stacks of [5, 5, 2]
      const res = addItem(inv0, 'potion' as ItemId, 12, registry);
      expect(res.ok).toBe(true);
      if (res.ok) {
        const slots = res.value.pockets.medicine;
        expect(slots).toHaveLength(3);
        expect(slots[0]?.qty).toBe(5);
        expect(slots[1]?.qty).toBe(5);
        expect(slots[2]?.qty).toBe(2);
        expect(countItem(res.value, 'potion' as ItemId)).toBe(12);
      }
    });

    it('fills existing non-full stack before creating a new stack', () => {
      const inv0 = createEmptyInventory();
      const res1 = addItem(inv0, 'potion' as ItemId, 3, registry);
      if (!res1.ok) throw new Error();

      // Now add 4 more: 3 + 2 fills first stack (5), remaining 2 creates second stack
      const res2 = addItem(res1.value, 'potion' as ItemId, 4, registry);
      expect(res2.ok).toBe(true);
      if (res2.ok) {
        const slots = res2.value.pockets.medicine;
        expect(slots).toHaveLength(2);
        expect(slots[0]?.qty).toBe(5);
        expect(slots[1]?.qty).toBe(2);
      }
    });

    it('returns ERR_POCKET_FULL when pocket capacity is exceeded', () => {
      const inv0 = createEmptyInventory();
      // Set limit of 2 slots for medicine
      const limits = { medicine: 2 };
      // 12 potions require 3 slots -> should fail
      const res = addItem(inv0, 'potion' as ItemId, 12, registry, limits);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('ERR_POCKET_FULL');
        if (res.error.code === 'ERR_POCKET_FULL') {
          expect(res.error.pocket).toBe('medicine');
        }
      }
    });

    it('returns ERR_ITEM_NOT_FOUND when adding unrecognised item', () => {
      const inv0 = createEmptyInventory();
      const res = addItem(inv0, 'unknown_item' as ItemId, 1, registry);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('ERR_ITEM_NOT_FOUND');
      }
    });

    it('returns ERR_INVALID_PARAM for quantity <= 0', () => {
      const inv0 = createEmptyInventory();
      const res = addItem(inv0, 'potion' as ItemId, 0, registry);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('ERR_INVALID_PARAM');
      }
    });
  });

  describe('removeItem', () => {
    it('removes item quantity from stacks', () => {
      const inv0 = createEmptyInventory();
      const resAdd = addItem(inv0, 'potion' as ItemId, 12, registry); // [5, 5, 2]
      if (!resAdd.ok) throw new Error();

      // Remove 3: consumes the stack of 2 and 1 from the second stack -> [5, 4]
      const resRemove = removeItem(resAdd.value, 'potion' as ItemId, 3);
      expect(resRemove.ok).toBe(true);
      if (resRemove.ok) {
        expect(countItem(resRemove.value, 'potion' as ItemId)).toBe(9);
        const slots = resRemove.value.pockets.medicine;
        expect(slots).toHaveLength(2);
        expect(slots[0]?.qty).toBe(5);
        expect(slots[1]?.qty).toBe(4);
      }
    });

    it('returns ERR_INSUFFICIENT_QTY when removing more than owned', () => {
      const inv0 = createEmptyInventory();
      const resAdd = addItem(inv0, 'potion' as ItemId, 3, registry);
      if (!resAdd.ok) throw new Error();

      const resRemove = removeItem(resAdd.value, 'potion' as ItemId, 5);
      expect(resRemove.ok).toBe(false);
      if (!resRemove.ok) {
        expect(resRemove.error.code).toBe('ERR_INSUFFICIENT_QTY');
        if (resRemove.error.code === 'ERR_INSUFFICIENT_QTY') {
          expect(resRemove.error.available).toBe(3);
          expect(resRemove.error.requested).toBe(5);
        }
      }
    });

    it('returns ERR_INVALID_PARAM for qty <= 0', () => {
      const inv0 = createEmptyInventory();
      const res = removeItem(inv0, 'potion' as ItemId, -1);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('ERR_INVALID_PARAM');
      }
    });
  });

  describe('hasItem & countItem', () => {
    it('accurately counts and checks inventory presence', () => {
      const inv0 = createEmptyInventory();
      expect(hasItem(inv0, 'potion' as ItemId)).toBe(false);
      expect(countItem(inv0, 'potion' as ItemId)).toBe(0);

      const resAdd = addItem(inv0, 'potion' as ItemId, 5, registry);
      if (!resAdd.ok) throw new Error();

      expect(hasItem(resAdd.value, 'potion' as ItemId, 5)).toBe(true);
      expect(hasItem(resAdd.value, 'potion' as ItemId, 6)).toBe(false);
      expect(countItem(resAdd.value, 'potion' as ItemId)).toBe(5);
    });
  });

  describe('money operations', () => {
    it('canAfford, addMoney, and spendMoney work immutably', () => {
      const inv0 = createEmptyInventory();
      expect(canAfford(inv0, 100)).toBe(false);

      const resAdd = addMoney(inv0, 500);
      expect(resAdd.ok).toBe(true);
      if (!resAdd.ok) throw new Error();
      expect(resAdd.value.money).toBe(500);
      expect(canAfford(resAdd.value, 500)).toBe(true);
      expect(canAfford(resAdd.value, 501)).toBe(false);

      const resSpend = spendMoney(resAdd.value, 200);
      expect(resSpend.ok).toBe(true);
      if (!resSpend.ok) throw new Error();
      expect(resSpend.value.money).toBe(300);

      const resOverspend = spendMoney(resSpend.value, 400);
      expect(resOverspend.ok).toBe(false);
      if (!resOverspend.ok) {
        expect(resOverspend.error.code).toBe('ERR_INSUFFICIENT_MONEY');
      }
    });
  });

  describe('sortPocket', () => {
    it('sorts pocket by name', () => {
      const add1 = addItem(createEmptyInventory(), 'potion' as ItemId, 2, registry);
      if (!add1.ok) throw new Error();
      const add2 = addItem(add1.value, 'antidote' as ItemId, 5, registry);
      if (!add2.ok) throw new Error();
      const inv = add2.value;

      // Initially [potion, antidote]
      expect(inv.pockets.medicine[0]?.itemId).toBe('potion');

      // Sort by name -> [antidote, potion]
      const sorted = sortPocket(inv, 'medicine', 'name', registry);
      expect(sorted.ok).toBe(true);
      if (sorted.ok) {
        expect(sorted.value.pockets.medicine[0]?.itemId).toBe('antidote');
        expect(sorted.value.pockets.medicine[1]?.itemId).toBe('potion');
      }
    });

    it('sorts pocket by qty', () => {
      const add1 = addItem(createEmptyInventory(), 'potion' as ItemId, 2, registry);
      if (!add1.ok) throw new Error();
      const add2 = addItem(add1.value, 'antidote' as ItemId, 10, registry);
      if (!add2.ok) throw new Error();
      const inv = add2.value;

      const sorted = sortPocket(inv, 'medicine', 'qty', registry);
      expect(sorted.ok).toBe(true);
      if (sorted.ok) {
        expect(sorted.value.pockets.medicine[0]?.qty).toBe(10);
        expect(sorted.value.pockets.medicine[1]?.qty).toBe(2);
      }
    });
  });
});
