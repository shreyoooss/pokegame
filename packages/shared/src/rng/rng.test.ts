import { describe, it, expect } from 'vitest';
import { createRng } from './rng.js';

describe('createRng', () => {
  // ── Determinism ─────────────────────────────────────────────────────────────

  it('produces identical sequences from identical seeds', () => {
    const rng1 = createRng(42);
    const rng2 = createRng(42);
    for (let i = 0; i < 200; i++) {
      expect(rng1.next()).toBe(rng2.next());
    }
  });

  it('produces different sequences from different seeds', () => {
    const seq = (seed: number) =>
      Array.from({ length: 20 }, () => createRng(seed).next());
    // Astronomically unlikely for all 20 values to match
    expect(seq(0)).not.toEqual(seq(1));
  });

  // ── State save / restore ────────────────────────────────────────────────────

  it('restores state: createRng(getState()) produces the same future sequence', () => {
    const rng = createRng(12345);

    // Warm up
    for (let i = 0; i < 50; i++) rng.next();

    // Snapshot
    const savedState = rng.getState();
    const expected = Array.from({ length: 20 }, () => rng.next());

    // Restore and replay
    const restored = createRng(savedState);
    const actual = Array.from({ length: 20 }, () => restored.next());

    expect(actual).toEqual(expected);
  });

  it('getState() before any call equals (seed >>> 0)', () => {
    const seed = 999;
    const rng = createRng(seed);
    expect(rng.getState()).toBe(seed >>> 0);
  });

  // ── int() ──────────────────────────────────────────────────────────────────

  it('int() always returns values within [min, max]', () => {
    const rng = createRng(99);
    for (let i = 0; i < 2000; i++) {
      const v = rng.int(1, 6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
    }
  });

  it('int() can produce both endpoints', () => {
    const rng = createRng(0);
    const results = new Set<number>();
    for (let i = 0; i < 10_000; i++) results.add(rng.int(0, 1));
    expect(results.has(0)).toBe(true);
    expect(results.has(1)).toBe(true);
  });

  // ── chance() ───────────────────────────────────────────────────────────────

  it('chance(0) always returns false', () => {
    const rng = createRng(1);
    for (let i = 0; i < 100; i++) expect(rng.chance(0)).toBe(false);
  });

  it('chance(1) always returns true', () => {
    const rng = createRng(1);
    for (let i = 0; i < 100; i++) expect(rng.chance(1)).toBe(true);
  });

  it('chance(0.5) hits roughly 50% true over many trials', () => {
    const rng = createRng(777);
    let trues = 0;
    const trials = 10_000;
    for (let i = 0; i < trials; i++) {
      if (rng.chance(0.5)) trues++;
    }
    expect(trues / trials).toBeCloseTo(0.5, 1);
  });

  // ── pick() ─────────────────────────────────────────────────────────────────

  it('pick() returns elements from the array', () => {
    const rng = createRng(1);
    const arr = ['fire', 'water', 'grass', 'electric'] as const;
    for (let i = 0; i < 200; i++) {
      expect(arr).toContain(rng.pick(arr));
    }
  });

  it('pick() eventually returns every element (uniform distribution)', () => {
    const rng = createRng(1);
    const arr = [1, 2, 3, 4, 5] as const;
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(rng.pick(arr));
    expect(seen.size).toBe(arr.length);
  });

  it('pick() throws RangeError on an empty array', () => {
    const rng = createRng(1);
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  // ── next() range ───────────────────────────────────────────────────────────

  it('next() always returns values in [0, 1)', () => {
    const rng = createRng(0);
    for (let i = 0; i < 2000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
