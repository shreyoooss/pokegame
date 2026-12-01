/**
 * @module creature/typeChart
 *
 * Zod schema for the type-effectiveness chart and the pure
 * `getTypeEffectiveness` calculation function.
 *
 * @assumption The TypeChartSchema requires all 18 attacker-type keys in the
 * outer object (so the full chart must be provided) but the inner defender row
 * is a partial record — only non-neutral (non-1×) entries need to be listed.
 * Missing defender entries default to 1× effectiveness.
 *
 * @assumption `getTypeEffectiveness` accepts the chart as an explicit third
 * parameter rather than reading from a module-level singleton. This keeps the
 * function pure, testable with custom charts, and compliant with the "no
 * global mutable singletons" rule. The chart data lives in
 * `packages/content/data/typechart.json` and is loaded via GameRegistry.
 */
import { z } from 'zod';
import { CreatureTypeSchema } from '../types/primitives.js';
import type { CreatureType } from '../types/primitives.js';

// ── TypeChartSchema ───────────────────────────────────────────────────────────

/**
 * Valid type-effectiveness multiplier values.
 * 0 = immune, 0.5 = not very effective, 2 = super effective.
 * 1× entries are omitted from the data (absence means neutral).
 */
export const TypeEffectivenessValueSchema = z.union([
  z.literal(0),
  z.literal(0.5),
  z.literal(2),
]);
export type TypeEffectivenessValue = z.infer<typeof TypeEffectivenessValueSchema>;

/**
 * A defender row: maps some subset of CreatureType keys to their
 * effectiveness against that defender. Missing keys = 1× (neutral).
 */
export const TypeChartRowSchema = z.record(
  CreatureTypeSchema,
  TypeEffectivenessValueSchema,
);
export type TypeChartRow = z.infer<typeof TypeChartRowSchema>;

/**
 * Zod schema for the full 18×18 type-effectiveness chart.
 *
 * All 18 attacker-type keys are required; each value is a partial row
 * listing only non-neutral effectiveness values for defender types.
 */
export const TypeChartSchema = z.object({
  normal:   TypeChartRowSchema,
  fire:     TypeChartRowSchema,
  water:    TypeChartRowSchema,
  grass:    TypeChartRowSchema,
  electric: TypeChartRowSchema,
  ice:      TypeChartRowSchema,
  fighting: TypeChartRowSchema,
  poison:   TypeChartRowSchema,
  ground:   TypeChartRowSchema,
  flying:   TypeChartRowSchema,
  psychic:  TypeChartRowSchema,
  bug:      TypeChartRowSchema,
  rock:     TypeChartRowSchema,
  ghost:    TypeChartRowSchema,
  dragon:   TypeChartRowSchema,
  dark:     TypeChartRowSchema,
  steel:    TypeChartRowSchema,
  fairy:    TypeChartRowSchema,
});
export type TypeChart = z.infer<typeof TypeChartSchema>;

// ── Helper ────────────────────────────────────────────────────────────────────

/**
 * Calculates the combined type-effectiveness multiplier of `attackType`
 * against a defender with the given types.
 *
 * The result is the product of the multiplier against each individual
 * defender type, which correctly handles:
 * - Double weaknesses (2 × 2 = 4×)
 * - Double resistances (0.5 × 0.5 = 0.25×)
 * - Immunity + weakness (0 × 2 = 0×, still immune)
 *
 * @param attackType    - The elemental type of the attacking move.
 * @param defenderTypes - The 1 or 2 elemental types of the defending creature.
 * @param chart         - The parsed type chart (from {@link TypeChartSchema}).
 *
 * @example
 * ```ts
 * // Fire vs Water/Rock → 0.5 × 2 = 1× (neutral overall)
 * getTypeEffectiveness('fire', ['water', 'rock'], chart);
 * ```
 */
export function getTypeEffectiveness(
  attackType: CreatureType,
  defenderTypes: readonly CreatureType[],
  chart: TypeChart,
): number {
  return defenderTypes.reduce<number>((acc, defType) => {
    // With noUncheckedIndexedAccess, chart[attackType] is TypeChartRow | undefined.
    // The schema guarantees all 18 attacker keys are present, so the fallback
    // to {} is a safety net only.
    const row: TypeChartRow = chart[attackType] ?? {};
    // row[defType] is 0 | 0.5 | 2 | undefined; undefined means 1× (neutral).
    const mult = row[defType] ?? 1;
    return acc * mult;
  }, 1);
}
