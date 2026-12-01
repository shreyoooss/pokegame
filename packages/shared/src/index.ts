/**
 * @module @creature/shared
 * Public barrel – re-exports everything consumers need.
 * Add new sub-module exports here as features are implemented.
 */

// ── Utilities ─────────────────────────────────────────────────────────────────
export * from './util/result.js';

// ── RNG ───────────────────────────────────────────────────────────────────────
export * from './rng/rng.js';

// ── Primitives ────────────────────────────────────────────────────────────────
export * from './types/primitives.js';

// ── Schemas ───────────────────────────────────────────────────────────────────
export * from './schemas/move.js';
export * from './schemas/ability.js';
export * from './schemas/item.js';
export * from './schemas/species.js';
export * from './schemas/nature.js';
export * from './schemas/creatureInstance.js';

// ── Creature logic ────────────────────────────────────────────────────────────
export * from './creature/typeChart.js';
export * from './creature/stats.js';
export * from './creature/experience.js';
export * from './creature/factory.js';

// ── Items & Inventory ─────────────────────────────────────────────────────────
export * from './items/inventory.js';
export * from './items/useItem.js';

// ── World & Collision ─────────────────────────────────────────────────────────
export * from './world/types.js';
export * from './world/parser.js';
export * from './world/collision.js';

// ── State & Save System ───────────────────────────────────────────────────────
export * from './state/registry.js';
export * from './state/types.js';
export * from './state/gameState.js';
export * from './state/eventBus.js';
export * from './state/worldClock.js';
export * from './state/save.js';

/** Package version – useful for verifying workspace links. */
export const VERSION = '0.1.0' as const;
