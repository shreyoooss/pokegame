/**
 * @module rng
 *
 * Seeded pseudo-random number generator based on the Mulberry32 algorithm.
 *
 * @assumption `Math.random` is forbidden throughout @creature/shared (project
 * rule). All randomness must flow through an `Rng` instance so game logic is
 * fully deterministic and reproducible from a seed.
 *
 * @see https://gist.github.com/tommyettinger/46a874533244883189143505d203312c
 */

// ── Interface ──────────────────────────────────────────────────────────────────

/**
 * A seedable pseudo-random number generator.
 * Pass an `Rng` instance into any game function that requires randomness.
 */
export interface Rng {
  /**
   * Returns the next pseudo-random float in the range [0, 1).
   */
  next(): number;

  /**
   * Returns a pseudo-random integer in the closed range [min, max].
   * @param min - Inclusive lower bound (integer).
   * @param max - Inclusive upper bound (integer). Must be >= min.
   */
  int(min: number, max: number): number;

  /**
   * Returns `true` with probability `p`.
   * @param p - Probability in [0, 1]. Values ≤ 0 always return false;
   *            values ≥ 1 always return true.
   */
  chance(p: number): boolean;

  /**
   * Returns a uniformly random element from a non-empty readonly array.
   * @param arr - The array to pick from. Must be non-empty.
   * @throws {RangeError} When `arr` is empty.
   */
  pick<T>(arr: readonly T[]): T;

  /**
   * Returns the current internal state (a uint32) so it can be saved and
   * later restored via `createRng(savedState)` to replay the same sequence.
   */
  getState(): number;
}

// ── Implementation ─────────────────────────────────────────────────────────────

/**
 * Creates a Mulberry32-based {@link Rng} seeded with the given integer.
 *
 * Mulberry32 is a fast, high-quality 32-bit RNG suitable for games.
 * State is a single uint32, making save/restore trivial: `createRng(rng.getState())`
 * produces the identical future sequence from that point.
 *
 * @param seed - Any integer. The same seed always produces the same sequence.
 *
 * @example
 * ```ts
 * const rng = createRng(42);
 * rng.int(1, 6);     // d6 roll – deterministic
 * rng.chance(0.5);   // coin flip
 *
 * // Save and restore state
 * const saved = rng.getState();
 * const restored = createRng(saved); // continues the same sequence
 * ```
 */
export function createRng(seed: number): Rng {
  // Coerce to uint32 to make the seed canonical.
  let state = seed >>> 0;

  /**
   * Advances the internal state by one step and returns a float in [0, 1).
   * This is the core Mulberry32 step function.
   */
  function next(): number {
    // Advance state
    state = (state + 0x6d2b79f5) >>> 0;

    // Mix
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1) >>> 0;
    z = (z ^ Math.imul(z ^ (z >>> 7), z | 61)) >>> 0;
    z = (z ^ (z >>> 14)) >>> 0;

    // Normalize to [0, 1)
    return z / 0x100000000;
  }

  return {
    next,

    int(min: number, max: number): number {
      return Math.floor(next() * (max - min + 1)) + min;
    },

    chance(p: number): boolean {
      return next() < p;
    },

    pick<T>(arr: readonly T[]): T {
      if (arr.length === 0) {
        throw new RangeError('Rng.pick called on an empty array');
      }
      const idx = Math.floor(next() * arr.length);
      // With noUncheckedIndexedAccess, arr[idx] is typed T | undefined.
      // The bounds check above guarantees idx is in [0, arr.length - 1].
      return arr[idx] as T;
    },

    getState(): number {
      return state;
    },
  };
}
