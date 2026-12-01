import { describe, it, expect } from 'vitest';
import { SpeciesSchema } from './species.js';

const validSpecies = {
  id: 'bulbasaur',
  dexNumber: 1,
  name: 'Bulbasaur',
  types: ['grass', 'poison'],
  baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
  abilities: { primary: 'overgrow', hidden: 'chlorophyll' },
  catchRate: 45,
  baseExp: 64,
  growthRate: 'medium_slow',
  genderRatio: 1,
  eggGroups: ['monster', 'plant'],
  evYield: { spa: 1 },
  heightM: 0.7,
  weightKg: 6.9,
  learnset: [
    { level: 1, moveId: 'tackle' },
    { level: 1, moveId: 'growl' },
    { level: 7, moveId: 'leech_seed' },
  ],
  tmMoves: ['toxic', 'solar_beam'],
  tutorMoves: ['seed_bomb'],
  evolutions: [
    { to: 'ivysaur', method: { kind: 'level', level: 16 } },
  ],
  spriteKey: 'bulbasaur',
  cryKey: 'bulbasaur',
  spawnTags: ['grassland', 'forest'],
} as const;

describe('SpeciesSchema', () => {
  it('parses a valid species', () => {
    const result = SpeciesSchema.safeParse(validSpecies);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.id).toBe('bulbasaur');
      expect(result.data.types).toEqual(['grass', 'poison']);
      expect(result.data.evolutions).toHaveLength(1);
    }
  });

  it('allows a monotype species', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, types: ['fire'] });
    expect(result.success).toBe(true);
  });

  it('allows genderRatio = -1 (genderless)', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, genderRatio: -1 });
    expect(result.success).toBe(true);
  });

  it('allows an empty evolutions array (final-stage)', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, evolutions: [] });
    expect(result.success).toBe(true);
  });

  it('parses all evolution method kinds', () => {
    const evolutions = [
      { to: 'a', method: { kind: 'level', level: 20 } },
      { to: 'b', method: { kind: 'item', itemId: 'fire_stone' } },
      { to: 'c', method: { kind: 'friendship', minFriendship: 220, timeOfDay: 'day' } },
      { to: 'd', method: { kind: 'trade', heldItemId: 'metal_coat' } },
      { to: 'e', method: { kind: 'time_of_day', time: 'night' } },
    ];
    const result = SpeciesSchema.safeParse({ ...validSpecies, evolutions });
    expect(result.success).toBe(true);
  });

  it('rejects types array with more than 2 entries', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, types: ['fire', 'water', 'grass'] });
    expect(result.success).toBe(false);
  });

  it('rejects types array with 0 entries', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, types: [] });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid baseStats field (> 255)', () => {
    const result = SpeciesSchema.safeParse({
      ...validSpecies,
      baseStats: { ...validSpecies.baseStats, hp: 256 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects catchRate < 3', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, catchRate: 2 });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid genderRatio (-2)', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, genderRatio: -2 });
    expect(result.success).toBe(false);
  });

  it('rejects an ID with uppercase letters', () => {
    const result = SpeciesSchema.safeParse({ ...validSpecies, id: 'Bulbasaur' });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown evolution method kind', () => {
    const result = SpeciesSchema.safeParse({
      ...validSpecies,
      evolutions: [{ to: 'ivysaur', method: { kind: 'unknown' } }],
    });
    expect(result.success).toBe(false);
  });
});
