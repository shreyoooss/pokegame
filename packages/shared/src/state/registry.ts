/**
 * @module state/registry
 *
 * GameRegistry — the central read-only store for all static game data.
 * Provides typed getters returning Result<T, NotFoundError> and a factory
 * function that parses raw content, validates cross-references, and returns
 * either a fully-constructed registry or all accumulated errors.
 *
 * @assumption Items are included in RawContentBundle and the registry even
 * though no ItemSchema effects are implemented in Phase 2. This keeps the
 * cross-reference validator able to check evolution item IDs.
 */
import type { ZodTypeAny, ZodError } from 'zod';
import { MoveSchema } from '../schemas/move.js';
import { AbilitySchema } from '../schemas/ability.js';
import { ItemSchema } from '../schemas/item.js';
import { SpeciesSchema } from '../schemas/species.js';
import { NatureSchema } from '../schemas/nature.js';
import { TypeChartSchema } from '../creature/typeChart.js';
import { ok, err } from '../util/result.js';
import type { Result } from '../util/result.js';
import type { SpeciesId } from '../types/primitives.js';
import type { MoveId } from '../types/primitives.js';
import type { AbilityId } from '../types/primitives.js';
import type { ItemId } from '../types/primitives.js';
import type { Move } from '../schemas/move.js';
import type { Ability } from '../schemas/ability.js';
import type { Item } from '../schemas/item.js';
import type { Species } from '../schemas/species.js';
import type { Nature } from '../schemas/nature.js';
import type { TypeChart } from '../creature/typeChart.js';

// ── Error types ───────────────────────────────────────────────────────────────

/** Returned by registry getters when an ID cannot be resolved. */
export type NotFoundError = { readonly code: 'NOT_FOUND'; readonly id: string };

/** A single validation failure from schema parsing or cross-reference checking. */
export type ValidationError = {
  readonly code: 'SCHEMA_ERROR' | 'CROSS_REF_ERROR';
  /** Dot-notation path to the offending field (e.g. `'species[2].learnset[0].moveId'`). */
  readonly path: string;
  readonly message: string;
};

// ── Raw content bundle ────────────────────────────────────────────────────────

/**
 * Raw (unparsed) arrays/objects loaded from the content package.
 * Pass this to {@link buildRegistry} to get a validated {@link GameRegistry}.
 */
export interface RawContentBundle {
  readonly species:   readonly unknown[];
  readonly moves:     readonly unknown[];
  readonly abilities: readonly unknown[];
  readonly items:     readonly unknown[];
  readonly typeChart: unknown;
  readonly natures:   readonly unknown[];
}

// ── GameRegistry ──────────────────────────────────────────────────────────────

/**
 * Immutable, read-only store of all static game data.
 *
 * Construct via {@link buildRegistry}; do not instantiate directly.
 * All getters return a {@link Result} so callers handle missing IDs explicitly.
 */
export class GameRegistry {
  readonly #species:   Map<SpeciesId, Species>;
  readonly #moves:     Map<MoveId, Move>;
  readonly #abilities: Map<AbilityId, Ability>;
  readonly #items:     Map<ItemId, Item>;
  readonly #typeChart: TypeChart;
  readonly #natures:   Map<string, Nature>;

  /** @internal Use {@link buildRegistry} to construct a GameRegistry. */
  constructor(
    species:   Map<SpeciesId, Species>,
    moves:     Map<MoveId, Move>,
    abilities: Map<AbilityId, Ability>,
    items:     Map<ItemId, Item>,
    typeChart: TypeChart,
    natures:   Map<string, Nature>,
  ) {
    this.#species   = species;
    this.#moves     = moves;
    this.#abilities = abilities;
    this.#items     = items;
    this.#typeChart = typeChart;
    this.#natures   = natures;
  }

  /**
   * Returns the number of species loaded.
   */
  get speciesCount(): number { return this.#species.size; }
  /** Returns the number of moves loaded. */
  get moveCount():    number { return this.#moves.size; }
  /** Returns the number of abilities loaded. */
  get abilityCount(): number { return this.#abilities.size; }
  /** Returns the number of items loaded. */
  get itemCount():    number { return this.#items.size; }
  /** Returns the number of natures loaded. */
  get natureCount():  number { return this.#natures.size; }

  /**
   * Looks up a {@link Species} by its branded ID.
   * @param id - Branded SpeciesId.
   * @returns `Ok(species)` or `Err({code:'NOT_FOUND', id})`.
   */
  getSpecies(id: SpeciesId): Result<Species, NotFoundError> {
    const v = this.#species.get(id);
    return v !== undefined ? ok(v) : err({ code: 'NOT_FOUND', id });
  }

  /**
   * Looks up a {@link Move} by its branded ID.
   * @param id - Branded MoveId.
   * @returns `Ok(move)` or `Err({code:'NOT_FOUND', id})`.
   */
  getMove(id: MoveId): Result<Move, NotFoundError> {
    const v = this.#moves.get(id);
    return v !== undefined ? ok(v) : err({ code: 'NOT_FOUND', id });
  }

  /**
   * Looks up an {@link Ability} by its branded ID.
   * @param id - Branded AbilityId.
   * @returns `Ok(ability)` or `Err({code:'NOT_FOUND', id})`.
   */
  getAbility(id: AbilityId): Result<Ability, NotFoundError> {
    const v = this.#abilities.get(id);
    return v !== undefined ? ok(v) : err({ code: 'NOT_FOUND', id });
  }

  /**
   * Looks up an {@link Item} by its branded ID.
   * @param id - Branded ItemId.
   * @returns `Ok(item)` or `Err({code:'NOT_FOUND', id})`.
   */
  getItem(id: ItemId): Result<Item, NotFoundError> {
    const v = this.#items.get(id);
    return v !== undefined ? ok(v) : err({ code: 'NOT_FOUND', id });
  }

  /**
   * Looks up a {@link Nature} by its lowercase string ID.
   * @param id - Nature id string (e.g. `'adamant'`).
   * @returns `Ok(nature)` or `Err({code:'NOT_FOUND', id})`.
   */
  getNature(id: string): Result<Nature, NotFoundError> {
    const v = this.#natures.get(id);
    return v !== undefined ? ok(v) : err({ code: 'NOT_FOUND', id });
  }

  /**
   * Returns the full parsed {@link TypeChart} for move-effectiveness
   * calculations. Pass this to {@link getTypeEffectiveness}.
   */
  get typeChart(): TypeChart {
    return this.#typeChart;
  }

  /** Iterates over all loaded species (insertion order). */
  allSpecies(): IterableIterator<Species> {
    return this.#species.values();
  }

  /** Iterates over all loaded moves (insertion order). */
  allMoves(): IterableIterator<Move> {
    return this.#moves.values();
  }

  /** Iterates over all loaded natures (insertion order). */
  allNatures(): IterableIterator<Nature> {
    return this.#natures.values();
  }
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function zodToValidationErrors(error: ZodError, basePath: string): ValidationError[] {
  return error.errors.map((issue) => ({
    code: 'SCHEMA_ERROR' as const,
    path: issue.path.length > 0
      ? `${basePath}.${issue.path.join('.')}`
      : basePath,
    message: issue.message,
  }));
}

/**
 * Parses each element of `rawArray` through `schema`, adds schema errors to
 * `errors`, and returns the array of successfully parsed items.
 */
function parseCollection<T>(
  rawArray: readonly unknown[],
  schema: ZodTypeAny,
  collectionName: string,
  errors: ValidationError[],
): T[] {
  const results: T[] = [];
  rawArray.forEach((raw, idx) => {
    const r = schema.safeParse(raw);
    if (r.success) {
      results.push(r.data as T);
    } else {
      errors.push(...zodToValidationErrors(r.error as ZodError, `${collectionName}[${idx}]`));
    }
  });
  return results;
}

/**
 * Performs cross-reference validation on successfully parsed data.
 * Returns all cross-reference errors found (does not stop on first).
 */
function validateCrossRefs(
  speciesArr:   Species[],
  speciesMap:   Map<SpeciesId, Species>,
  movesMap:     Map<MoveId, Move>,
  abilitiesMap: Map<AbilityId, Ability>,
  itemsMap:     Map<ItemId, Item>,
): ValidationError[] {
  const errors: ValidationError[] = [];

  for (const sp of speciesArr) {
    const base = `species.${sp.id}`;

    // Learnset move IDs
    let li = 0;
    for (const entry of sp.learnset) {
      if (!movesMap.has(entry.moveId)) {
        errors.push({
          code: 'CROSS_REF_ERROR',
          path: `${base}.learnset[${li}].moveId`,
          message: `Move '${entry.moveId}' not found in moves registry`,
        });
      }
      li++;
    }

    // TM move IDs
    if (sp.tmMoves !== undefined) {
      let ti = 0;
      for (const moveId of sp.tmMoves) {
        if (!movesMap.has(moveId)) {
          errors.push({
            code: 'CROSS_REF_ERROR',
            path: `${base}.tmMoves[${ti}]`,
            message: `Move '${moveId}' not found in moves registry`,
          });
        }
        ti++;
      }
    }

    // Tutor move IDs
    if (sp.tutorMoves !== undefined) {
      let ti = 0;
      for (const moveId of sp.tutorMoves) {
        if (!movesMap.has(moveId)) {
          errors.push({
            code: 'CROSS_REF_ERROR',
            path: `${base}.tutorMoves[${ti}]`,
            message: `Move '${moveId}' not found in moves registry`,
          });
        }
        ti++;
      }
    }

    // Ability IDs
    if (!abilitiesMap.has(sp.abilities.primary)) {
      errors.push({
        code: 'CROSS_REF_ERROR',
        path: `${base}.abilities.primary`,
        message: `Ability '${sp.abilities.primary}' not found in abilities registry`,
      });
    }
    if (sp.abilities.secondary !== undefined && !abilitiesMap.has(sp.abilities.secondary)) {
      errors.push({
        code: 'CROSS_REF_ERROR',
        path: `${base}.abilities.secondary`,
        message: `Ability '${sp.abilities.secondary}' not found in abilities registry`,
      });
    }
    if (sp.abilities.hidden !== undefined && !abilitiesMap.has(sp.abilities.hidden)) {
      errors.push({
        code: 'CROSS_REF_ERROR',
        path: `${base}.abilities.hidden`,
        message: `Ability '${sp.abilities.hidden}' not found in abilities registry`,
      });
    }

    // Evolution cross-refs
    let ei = 0;
    for (const evo of sp.evolutions) {
      const evoBase = `${base}.evolutions[${ei}]`;
      if (!speciesMap.has(evo.to)) {
        errors.push({
          code: 'CROSS_REF_ERROR',
          path: `${evoBase}.to`,
          message: `Evolution target species '${evo.to}' not found in species registry`,
        });
      }
      if (evo.method.kind === 'item' && !itemsMap.has(evo.method.itemId)) {
        errors.push({
          code: 'CROSS_REF_ERROR',
          path: `${evoBase}.method.itemId`,
          message: `Evolution item '${evo.method.itemId}' not found in items registry`,
        });
      }
      if (
        evo.method.kind === 'trade' &&
        evo.method.heldItemId !== undefined &&
        !itemsMap.has(evo.method.heldItemId)
      ) {
        errors.push({
          code: 'CROSS_REF_ERROR',
          path: `${evoBase}.method.heldItemId`,
          message: `Trade held item '${evo.method.heldItemId}' not found in items registry`,
        });
      }
      ei++;
    }
  }

  return errors;
}

// ── buildRegistry ─────────────────────────────────────────────────────────────

/**
 * Parses a {@link RawContentBundle}, validates all Zod schemas and
 * cross-references, then constructs a {@link GameRegistry}.
 *
 * Errors are collected exhaustively — parsing continues after a failure so
 * all problems are reported at once.
 *
 * @param raw - Unparsed content bundle (typically loaded from JSON files).
 * @returns `Ok(registry)` if everything is valid, or
 *          `Err(errors)` with every schema and cross-reference error found.
 */
export function buildRegistry(raw: RawContentBundle): Result<GameRegistry, ValidationError[]> {
  const errors: ValidationError[] = [];

  // ── Schema parsing ─────────────────────────────────────────────────────────
  const moves     = parseCollection<Move>    (raw.moves,     MoveSchema,     'moves',     errors);
  const abilities = parseCollection<Ability> (raw.abilities, AbilitySchema,  'abilities', errors);
  const items     = parseCollection<Item>    (raw.items,     ItemSchema,     'items',     errors);
  const natures   = parseCollection<Nature>  (raw.natures,   NatureSchema,   'natures',   errors);
  const species   = parseCollection<Species> (raw.species,   SpeciesSchema,  'species',   errors);

  const typeChartResult = TypeChartSchema.safeParse(raw.typeChart);
  let typeChart: TypeChart | null = null;
  if (!typeChartResult.success) {
    errors.push(...zodToValidationErrors(typeChartResult.error, 'typeChart'));
  } else {
    typeChart = typeChartResult.data;
  }

  // ── Cross-reference validation (on successfully parsed data) ───────────────
  const movesMap     = new Map<MoveId, Move>    (moves.map     (m => [m.id, m]));
  const abilitiesMap = new Map<AbilityId, Ability>(abilities.map(a => [a.id, a]));
  const itemsMap     = new Map<ItemId, Item>    (items.map     (i => [i.id, i]));
  const speciesMap   = new Map<SpeciesId, Species>(species.map (s => [s.id, s]));

  const crossRefErrors = validateCrossRefs(species, speciesMap, movesMap, abilitiesMap, itemsMap);
  errors.push(...crossRefErrors);

  if (errors.length > 0) {
    return err(errors);
  }

  // typeChart is non-null here because typeChartResult.success = true
  // (otherwise errors would be non-empty and we'd have returned above).
  const naturesMap = new Map<string, Nature>(natures.map(n => [n.id, n]));
  return ok(new GameRegistry(speciesMap, movesMap, abilitiesMap, itemsMap, typeChart!, naturesMap));
}

// ── createEmptyRegistry ───────────────────────────────────────────────────────

/**
 * Creates an empty {@link GameRegistry} containing no entities and a neutral type chart.
 * Useful for bootstrapping initial game states or isolated tests.
 */
export function createEmptyRegistry(): GameRegistry {
  const emptyRow = {};
  const emptyChart: TypeChart = {
    normal: emptyRow,
    fire: emptyRow,
    water: emptyRow,
    grass: emptyRow,
    electric: emptyRow,
    ice: emptyRow,
    fighting: emptyRow,
    poison: emptyRow,
    ground: emptyRow,
    flying: emptyRow,
    psychic: emptyRow,
    bug: emptyRow,
    rock: emptyRow,
    ghost: emptyRow,
    dragon: emptyRow,
    dark: emptyRow,
    steel: emptyRow,
    fairy: emptyRow,
  };

  return new GameRegistry(
    new Map(),
    new Map(),
    new Map(),
    new Map(),
    emptyChart,
    new Map(),
  );
}

