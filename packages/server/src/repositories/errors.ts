/**
 * @module server/repositories/errors
 *
 * Shared typed error definitions for repository operations.
 */

/** Typed repository errors returned via `Result<T, RepositoryError>`. */
export type RepositoryError =
  | { readonly code: 'ERR_NOT_FOUND'; readonly entity: string; readonly id: string }
  | {
      readonly code: 'ERR_CONFLICT';
      readonly characterId: string;
      readonly expectedUpdatedAt: number;
      readonly actualUpdatedAt: number;
    }
  | { readonly code: 'ERR_UNIQUE_CONSTRAINT'; readonly field: string; readonly message: string }
  | { readonly code: 'ERR_VALIDATION'; readonly issues: readonly string[] }
  | { readonly code: 'ERR_CORRUPT_DATA'; readonly field: string; readonly issues: readonly string[] }
  | { readonly code: 'ERR_DB_FAILURE'; readonly message: string };
