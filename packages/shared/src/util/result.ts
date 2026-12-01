/**
 * @module result
 *
 * A minimal, typed Result<T, E> implementation.
 *
 * @assumption Expected failures are represented as Result objects so callers
 * can handle them without catching exceptions. Unexpected / programmer errors
 * (e.g. violated invariants) may still throw.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

/** A successful result wrapping a value of type T. */
export type Ok<T> = { readonly ok: true; readonly value: T };

/** A failed result wrapping an error of type E. */
export type Err<E> = { readonly ok: false; readonly error: E };

/**
 * Discriminated union of {@link Ok} and {@link Err}.
 * Use for all expected failure paths instead of throwing.
 *
 * @example
 * ```ts
 * function divide(a: number, b: number): Result<number, string> {
 *   if (b === 0) return err('division by zero');
 *   return ok(a / b);
 * }
 *
 * const r = divide(10, 2);
 * if (r.ok) console.log(r.value); // 5
 * ```
 */
export type Result<T, E> = Ok<T> | Err<E>;

// ── Constructors ──────────────────────────────────────────────────────────────

/**
 * Constructs a successful {@link Result}.
 * @param value - The success value.
 */
export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

/**
 * Constructs a failed {@link Result}.
 * @param error - The error value.
 */
export function err<E>(error: E): Err<E> {
  return { ok: false, error };
}

// ── Narrowing helpers ─────────────────────────────────────────────────────────

/**
 * Type-guard: narrows a {@link Result} to its {@link Ok} branch.
 * @param result - The result to inspect.
 */
export function isOk<T, E>(result: Result<T, E>): result is Ok<T> {
  return result.ok;
}

/**
 * Type-guard: narrows a {@link Result} to its {@link Err} branch.
 * @param result - The result to inspect.
 */
export function isErr<T, E>(result: Result<T, E>): result is Err<E> {
  return !result.ok;
}

// ── Combinators ───────────────────────────────────────────────────────────────

/**
 * Maps the value inside an {@link Ok}; passes through {@link Err} unchanged.
 * @param result - The result to transform.
 * @param fn - Mapping function applied only on success.
 */
export function mapOk<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return result.ok ? ok(fn(result.value)) : result;
}

/**
 * Maps the error inside an {@link Err}; passes through {@link Ok} unchanged.
 * @param result - The result to transform.
 * @param fn - Mapping function applied only on failure.
 */
export function mapErr<T, E, F>(result: Result<T, E>, fn: (error: E) => F): Result<T, F> {
  return result.ok ? result : err(fn(result.error));
}
