import { describe, it, expect } from 'vitest';
import { ItemSchema } from './item.js';

const validItem = {
  id: 'potion',
  name: 'Potion',
  description: 'Restores 20 HP.',
  pocket: 'medicine',
  price: 200,
  sellPrice: 100,
  stackLimit: 99,
  usableIn: ['overworld', 'battle', 'on_creature'],
  consumable: true,
  effect: {
    kind: 'heal_hp',
    amount: 20,
  },
} as const;

describe('ItemSchema', () => {
  it('parses a valid item fixture', () => {
    const res = ItemSchema.safeParse(validItem);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.id).toBe('potion');
      expect(res.data.pocket).toBe('medicine');
      expect(res.data.stackLimit).toBe(99);
    }
  });

  it('defaults stackLimit to 99 when omitted', () => {
    const { stackLimit: _, ...withoutStack } = validItem;
    const res = ItemSchema.safeParse(withoutStack);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.stackLimit).toBe(99);
    }
  });

  it('rejects negative prices', () => {
    expect(ItemSchema.safeParse({ ...validItem, price: -1 }).success).toBe(false);
    expect(ItemSchema.safeParse({ ...validItem, sellPrice: -5 }).success).toBe(false);
  });

  it('rejects invalid pocket name', () => {
    const res = ItemSchema.safeParse({ ...validItem, pocket: 'backpack' });
    expect(res.success).toBe(false);
  });

  it('rejects uppercase id', () => {
    const res = ItemSchema.safeParse({ ...validItem, id: 'Potion' });
    expect(res.success).toBe(false);
  });

  it('parses all effect kinds', () => {
    const effects = [
      { kind: 'heal_hp', amount: 50 },
      { kind: 'heal_hp', amount: { fractionOfMax: 0.5 } },
      { kind: 'cure_status', statuses: ['poison', 'toxic'] },
      { kind: 'cure_status', statuses: 'all' },
      { kind: 'revive', fractionOfMax: 1.0 },
      { kind: 'restore_pp', amount: 10, scope: 'one_move' },
      { kind: 'restore_pp', amount: 'all', scope: 'all_moves' },
      { kind: 'stat_boost_battle', stat: 'atk', stages: 2 },
      {
        kind: 'catch_ball',
        catchMultiplier: 3.5,
        conditionalMultipliers: [{ condition: 'night', multiplier: 3.5 }],
      },
      { kind: 'evolution_stone' },
      { kind: 'teach_move', moveId: 'flamethrower' },
      { kind: 'ev_vitamin', stat: 'atk' },
      { kind: 'key_item', flagId: 'has_bicycle' },
      { kind: 'custom', handlerId: 'flute_handler' },
    ];

    for (const effect of effects) {
      const res = ItemSchema.safeParse({ ...validItem, effect });
      expect(res.success, `Failed to parse effect kind: ${effect.kind}`).toBe(true);
    }
  });

  it('rejects unknown effect kind', () => {
    const res = ItemSchema.safeParse({
      ...validItem,
      effect: { kind: 'unknown_effect' },
    });
    expect(res.success).toBe(false);
  });
});
