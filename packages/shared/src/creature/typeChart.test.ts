import { describe, it, expect } from 'vitest';
import { TypeChartSchema, getTypeEffectiveness } from './typeChart.js';
import type { TypeChart } from './typeChart.js';

// ── Minimal chart fixture ─────────────────────────────────────────────────────

/** A stripped-down chart used for unit tests (only fire row filled in full). */
const minimalChart: TypeChart = TypeChartSchema.parse({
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
});

// ── Schema tests ──────────────────────────────────────────────────────────────

describe('TypeChartSchema', () => {
  it('parses the full 18-type chart', () => {
    const result = TypeChartSchema.safeParse(minimalChart);
    expect(result.success).toBe(true);
  });

  it('allows empty inner rows (all types neutral against that attacker)', () => {
    const result = TypeChartSchema.safeParse({ ...minimalChart, normal: {} });
    expect(result.success).toBe(true);
  });

  it('rejects an invalid effectiveness value (e.g. 3)', () => {
    const result = TypeChartSchema.safeParse({
      ...minimalChart,
      fire: { water: 3 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects a missing required attacker-type key', () => {
    // Drop the 'fairy' key – should fail because all 18 are required.
    const { fairy: _, ...withoutFairy } = minimalChart;
    const result = TypeChartSchema.safeParse(withoutFairy);
    expect(result.success).toBe(false);
  });
});

// ── getTypeEffectiveness tests ─────────────────────────────────────────────────

describe('getTypeEffectiveness', () => {
  it('returns 1 for a neutral matchup', () => {
    expect(getTypeEffectiveness('fire', ['normal'], minimalChart)).toBe(1);
  });

  it('returns 2 for a super-effective matchup (fire vs grass)', () => {
    expect(getTypeEffectiveness('fire', ['grass'], minimalChart)).toBe(2);
  });

  it('returns 0.5 for a not-very-effective matchup (fire vs water)', () => {
    expect(getTypeEffectiveness('fire', ['water'], minimalChart)).toBe(0.5);
  });

  it('returns 0 for an immune matchup (electric vs ground)', () => {
    expect(getTypeEffectiveness('electric', ['ground'], minimalChart)).toBe(0);
  });

  it('returns 4 for a double-weakness (fire vs grass/bug)', () => {
    expect(getTypeEffectiveness('fire', ['grass', 'bug'], minimalChart)).toBe(4);
  });

  it('returns 0.25 for a double-resistance (fire vs fire/dragon)', () => {
    expect(getTypeEffectiveness('fire', ['fire', 'dragon'], minimalChart)).toBe(0.25);
  });

  it('returns 0 when one type is immune even if the other is weak (ground vs flying/grass)', () => {
    // ground vs flying = 0, ground vs grass = 0.5 → 0 × 0.5 = 0
    expect(getTypeEffectiveness('ground', ['flying', 'grass'], minimalChart)).toBe(0);
  });

  it('returns 1 when weaknesses and resistances cancel (fire vs water/grass)', () => {
    // fire vs water = 0.5, fire vs grass = 2 → 0.5 × 2 = 1
    expect(getTypeEffectiveness('fire', ['water', 'grass'], minimalChart)).toBe(1);
  });

  it('returns 1 for an empty defenderTypes array', () => {
    expect(getTypeEffectiveness('fire', [], minimalChart)).toBe(1);
  });
});
