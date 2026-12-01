import { describe, it, expect } from 'vitest';
import { NatureSchema, NATURES, getNatureMultiplier } from './nature.js';

describe('NatureSchema', () => {
  it('parses a valid non-neutral nature', () => {
    const result = NatureSchema.safeParse({
      id: 'adamant', name: 'Adamant', increased: 'atk', decreased: 'spa',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.increased).toBe('atk');
      expect(result.data.decreased).toBe('spa');
    }
  });

  it('parses a valid neutral nature (null/null)', () => {
    const result = NatureSchema.safeParse({
      id: 'hardy', name: 'Hardy', increased: null, decreased: null,
    });
    expect(result.success).toBe(true);
  });

  it('rejects an invalid increased stat (hp is not a valid NatureStat)', () => {
    const result = NatureSchema.safeParse({
      id: 'test', name: 'Test', increased: 'hp', decreased: null,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid decreased stat (acc is not a valid NatureStat)', () => {
    const result = NatureSchema.safeParse({
      id: 'test', name: 'Test', increased: null, decreased: 'acc',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty id', () => {
    const result = NatureSchema.safeParse({
      id: '', name: 'Hardy', increased: null, decreased: null,
    });
    expect(result.success).toBe(false);
  });
});

describe('NATURES constant', () => {
  it('contains exactly 25 entries', () => {
    expect(NATURES).toHaveLength(25);
  });

  it('every entry is valid per NatureSchema', () => {
    for (const n of NATURES) {
      const result = NatureSchema.safeParse(n);
      expect(result.success, `Nature '${n.id}' failed schema validation`).toBe(true);
    }
  });

  it('contains exactly 5 neutral natures', () => {
    const neutral = NATURES.filter(n => n.increased === null && n.decreased === null);
    expect(neutral).toHaveLength(5);
  });

  it('all nature ids are unique', () => {
    const ids = NATURES.map(n => n.id);
    expect(new Set(ids).size).toBe(NATURES.length);
  });
});

describe('getNatureMultiplier', () => {
  const adamant = NATURES.find(n => n.id === 'adamant')!;
  const timid   = NATURES.find(n => n.id === 'timid')!;
  const hardy   = NATURES.find(n => n.id === 'hardy')!;

  it('returns 1.1 for the boosted stat', () => {
    expect(getNatureMultiplier(adamant, 'atk')).toBeCloseTo(1.1);
    expect(getNatureMultiplier(timid,   'spe')).toBeCloseTo(1.1);
  });

  it('returns 0.9 for the penalised stat', () => {
    expect(getNatureMultiplier(adamant, 'spa')).toBeCloseTo(0.9);
    expect(getNatureMultiplier(timid,   'atk')).toBeCloseTo(0.9);
  });

  it('returns 1.0 for unaffected stats', () => {
    expect(getNatureMultiplier(adamant, 'def')).toBe(1.0);
    expect(getNatureMultiplier(adamant, 'spd')).toBe(1.0);
    expect(getNatureMultiplier(adamant, 'spe')).toBe(1.0);
  });

  it('returns 1.0 for HP (natures never affect HP)', () => {
    expect(getNatureMultiplier(adamant, 'hp')).toBe(1.0);
    expect(getNatureMultiplier(timid,   'hp')).toBe(1.0);
  });

  it('returns 1.0 for all stats on a neutral nature', () => {
    for (const stat of ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const) {
      expect(getNatureMultiplier(hardy, stat)).toBe(1.0);
    }
  });
});
