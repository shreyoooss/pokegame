import { describe, it, expect } from 'vitest';
import { buildRegistry } from './registry.js';
import type { RawContentBundle } from './registry.js';

// ── Shared fixtures ───────────────────────────────────────────────────────────

const rawMove = {
  id: 'tackle', name: 'Tackle', type: 'normal', category: 'physical',
  power: 40, accuracy: 100, pp: 35, priority: 0, target: 'single_enemy',
  flags: ['contact', 'protectable'], critStage: 0, effects: [],
};

const rawAbility = {
  id: 'overgrow', name: 'Overgrow',
  description: 'Powers up Grass-type moves in a pinch.', hooks: [],
};

const rawItem = {
  id: 'oran_berry',
  name: 'Oran Berry',
  description: 'Restores 10 HP.',
  pocket: 'medicine',
  price: 100,
  sellPrice: 50,
  stackLimit: 99,
  usableIn: ['overworld', 'battle', 'on_creature'],
  consumable: true,
  effect: {
    kind: 'heal_hp',
    amount: 10,
  },
};

const rawNature = {
  id: 'hardy', name: 'Hardy', increased: null, decreased: null,
};

const rawTypeChart = {
  normal:   { rock: 0.5, steel: 0.5, ghost: 0 },
  fire:     { fire: 0.5, water: 0.5, rock: 0.5, dragon: 0.5, grass: 2, ice: 2, bug: 2, steel: 2 },
  water:    { water: 0.5, grass: 0.5, dragon: 0.5, fire: 2, ground: 2, rock: 2 },
  grass:    { fire: 0.5, grass: 0.5, poison: 0.5, flying: 0.5, bug: 0.5, dragon: 0.5, steel: 0.5, water: 2, ground: 2, rock: 2 },
  electric: { grass: 0.5, electric: 0.5, dragon: 0.5, ground: 0, water: 2, flying: 2 },
  ice:      { water: 0.5, ice: 0.5, steel: 0.5, fire: 0.5, grass: 2, ground: 2, flying: 2, dragon: 2 },
  fighting: { poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, fairy: 0.5, ghost: 0, normal: 2, ice: 2, rock: 2, dark: 2, steel: 2 },
  poison:   { poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, grass: 2, fairy: 2 },
  ground:   { grass: 0.5, bug: 0.5, flying: 0, fire: 2, electric: 2, poison: 2, rock: 2, steel: 2 },
  flying:   { electric: 0.5, rock: 0.5, steel: 0.5, grass: 2, fighting: 2, bug: 2 },
  psychic:  { psychic: 0.5, steel: 0.5, dark: 0, fighting: 2, poison: 2 },
  bug:      { fire: 0.5, fighting: 0.5, flying: 0.5, ghost: 0.5, steel: 0.5, fairy: 0.5, grass: 2, psychic: 2, dark: 2 },
  rock:     { fighting: 0.5, ground: 0.5, steel: 0.5, fire: 2, ice: 2, flying: 2, bug: 2 },
  ghost:    { normal: 0, dark: 0.5, ghost: 2, psychic: 2 },
  dragon:   { steel: 0.5, fairy: 0, dragon: 2 },
  dark:     { fighting: 0.5, dark: 0.5, fairy: 0.5, ghost: 2, psychic: 2 },
  steel:    { fire: 0.5, water: 0.5, electric: 0.5, steel: 0.5, ice: 2, rock: 2, fairy: 2 },
  fairy:    { fire: 0.5, poison: 0.5, steel: 0.5, fighting: 2, dragon: 2, dark: 2 },
};

const rawSpecies = {
  id: 'bulbasaur', dexNumber: 1, name: 'Bulbasaur',
  types: ['grass', 'poison'],
  baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
  abilities: { primary: 'overgrow' },
  catchRate: 45, baseExp: 64, growthRate: 'medium_slow',
  genderRatio: 1, evYield: { spa: 1 },
  heightM: 0.7, weightKg: 6.9,
  learnset: [{ level: 1, moveId: 'tackle' }],
  evolutions: [],
  spriteKey: 'bulbasaur', cryKey: 'bulbasaur', spawnTags: ['forest'],
};

const validBundle: RawContentBundle = {
  moves:     [rawMove],
  abilities: [rawAbility],
  items:     [rawItem],
  natures:   [rawNature],
  species:   [rawSpecies],
  typeChart: rawTypeChart,
};

// ── buildRegistry happy-path tests ────────────────────────────────────────────

describe('buildRegistry – valid bundle', () => {
  it('returns Ok(GameRegistry) for a fully valid bundle', () => {
    const result = buildRegistry(validBundle);
    expect(result.ok).toBe(true);
  });

  it('registry getters return Ok for known IDs', () => {
    const result = buildRegistry(validBundle);
    if (!result.ok) throw new Error('expected Ok');
    const reg = result.value;

    expect(reg.getMove('tackle' as Parameters<typeof reg.getMove>[0]).ok).toBe(true);
    expect(reg.getAbility('overgrow' as Parameters<typeof reg.getAbility>[0]).ok).toBe(true);
    expect(reg.getItem('oran_berry' as Parameters<typeof reg.getItem>[0]).ok).toBe(true);
    expect(reg.getSpecies('bulbasaur' as Parameters<typeof reg.getSpecies>[0]).ok).toBe(true);
    expect(reg.getNature('hardy').ok).toBe(true);
  });

  it('registry getters return Err(NOT_FOUND) for unknown IDs', () => {
    const result = buildRegistry(validBundle);
    if (!result.ok) throw new Error('expected Ok');
    const reg = result.value;

    const r = reg.getSpecies('unknown_species' as Parameters<typeof reg.getSpecies>[0]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('NOT_FOUND');
  });

  it('reports correct counts', () => {
    const result = buildRegistry(validBundle);
    if (!result.ok) throw new Error('expected Ok');
    const reg = result.value;
    expect(reg.speciesCount).toBe(1);
    expect(reg.moveCount).toBe(1);
    expect(reg.abilityCount).toBe(1);
    expect(reg.itemCount).toBe(1);
    expect(reg.natureCount).toBe(1);
  });

  it('exposes the typeChart for effectiveness calculations', () => {
    const result = buildRegistry(validBundle);
    if (!result.ok) throw new Error('expected Ok');
    expect(result.value.typeChart).toBeDefined();
    expect(result.value.typeChart.fire).toBeDefined();
  });
});

// ── buildRegistry schema-error tests ─────────────────────────────────────────

describe('buildRegistry – schema errors', () => {
  it('returns Err with SCHEMA_ERROR for an invalid move', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      moves: [{ ...rawMove, pp: 999 }], // pp > 64
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.some(e => e.code === 'SCHEMA_ERROR')).toBe(true);
    }
  });

  it('returns Err with SCHEMA_ERROR for an invalid species', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      species: [{ ...rawSpecies, catchRate: 1 }], // catchRate < 3
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.some(e => e.code === 'SCHEMA_ERROR')).toBe(true);
    }
  });

  it('collects ALL schema errors from multiple invalid items', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      moves: [
        { ...rawMove, id: 'BAD_ID' },     // invalid ID (uppercase)
        { ...rawMove, id: 'move2', pp: 0 }, // pp too low
      ],
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // Should report errors for both invalid moves
      expect(result.error.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('returns Err for an invalid typeChart', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      typeChart: { ...rawTypeChart, fire: { water: 3 } }, // 3 is not valid
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
  });
});

// ── buildRegistry cross-reference tests ───────────────────────────────────────

describe('buildRegistry – cross-reference errors', () => {
  it('returns CROSS_REF_ERROR when learnset references a non-existent move', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      species: [{
        ...rawSpecies,
        learnset: [{ level: 1, moveId: 'missing_move' }], // not in moves bundle
      }],
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const crossRefErrors = result.error.filter(e => e.code === 'CROSS_REF_ERROR');
      expect(crossRefErrors.length).toBeGreaterThan(0);
      expect(crossRefErrors[0]?.path).toContain('learnset');
    }
  });

  it('returns CROSS_REF_ERROR when primary ability does not exist', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      species: [{
        ...rawSpecies,
        abilities: { primary: 'nonexistent_ability' },
      }],
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const crossRefErrors = result.error.filter(e => e.code === 'CROSS_REF_ERROR');
      expect(crossRefErrors.some(e => e.path.includes('abilities.primary'))).toBe(true);
    }
  });

  it('returns CROSS_REF_ERROR when evolution target species does not exist', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      species: [{
        ...rawSpecies,
        evolutions: [{ to: 'missing_species', method: { kind: 'level', level: 16 } }],
      }],
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const crossRefErrors = result.error.filter(e => e.code === 'CROSS_REF_ERROR');
      expect(crossRefErrors.some(e => e.path.includes('evolutions'))).toBe(true);
    }
  });

  it('returns CROSS_REF_ERROR when item evolution references a non-existent item', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      species: [{
        ...rawSpecies,
        evolutions: [{ to: 'bulbasaur', method: { kind: 'item', itemId: 'missing_stone' } }],
      }],
    };
    // Note: 'bulbasaur' exists in speciesMap, but 'missing_stone' does not in items
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const crossRefErrors = result.error.filter(e => e.code === 'CROSS_REF_ERROR');
      expect(crossRefErrors.some(e => e.path.includes('method.itemId'))).toBe(true);
    }
  });

  it('collects ALL cross-reference errors (does not stop at first)', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      species: [{
        ...rawSpecies,
        learnset: [
          { level: 1, moveId: 'missing_1' },
          { level: 5, moveId: 'missing_2' },
        ],
        abilities: { primary: 'nonexistent_ability' },
      }],
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const crossRefErrors = result.error.filter(e => e.code === 'CROSS_REF_ERROR');
      // Expects: missing_1, missing_2 in learnset + nonexistent_ability in abilities
      expect(crossRefErrors.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('returns CROSS_REF_ERROR for tmMoves referencing a missing move', () => {
    const bundle: RawContentBundle = {
      ...validBundle,
      species: [{ ...rawSpecies, tmMoves: ['nonexistent_tm'] }],
    };
    const result = buildRegistry(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const crossRefErrors = result.error.filter(e => e.code === 'CROSS_REF_ERROR');
      expect(crossRefErrors.some(e => e.path.includes('tmMoves'))).toBe(true);
    }
  });
});
