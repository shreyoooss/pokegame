/**
 * @module state/save
 *
 * Serialization, deserialization, data integrity checksum verification,
 * version migration pipeline, and save storage interfaces/implementations.
 *
 * @assumption Checksum is calculated using a deterministic 32-bit FNV-1a hash.
 * If the serialized JSON is tampered with, deserialization will fail with
 * ERR_CHECKSUM_MISMATCH before parsing the schema.
 */
import type { GameState } from './types.js';
import { GameStateSchema } from './types.js';
import { ok, err } from '../util/result.js';
import type { Result } from '../util/result.js';

// ── Checksum Utility ──────────────────────────────────────────────────────────

/**
 * Computes a deterministic 32-bit FNV-1a hash formatted as an 8-character hex string.
 *
 * @param str - Input string to hash.
 */
export function computeChecksum(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// ── Save Envelope & Errors ────────────────────────────────────────────────────

/** Save file envelope holding version, checksum, and payload. */
export interface SaveEnvelope {
  readonly version: number;
  readonly checksum: string;
  readonly payload: unknown;
}

/** Error union returned by save operations. */
export type SaveError =
  | { readonly code: 'ERR_INVALID_JSON'; readonly message: string }
  | { readonly code: 'ERR_CHECKSUM_MISMATCH'; readonly expected: string; readonly actual: string }
  | { readonly code: 'ERR_MIGRATION_FAILED'; readonly fromVersion: number; readonly message: string }
  | { readonly code: 'ERR_SCHEMA_VALIDATION'; readonly issues: readonly string[] }
  | { readonly code: 'ERR_SLOT_NOT_FOUND'; readonly slot: string }
  | { readonly code: 'ERR_STORAGE_UNAVAILABLE'; readonly message: string }
  | { readonly code: 'ERR_STORAGE_WRITE_FAILED'; readonly message: string };

// ── Migration Pipeline ────────────────────────────────────────────────────────

/** Migration function signature converting old save data to next version format. */
export type SaveMigrationFn = (oldData: unknown) => unknown;

/**
 * Default built-in migrations table: maps fromVersion -> migration function.
 * v0 -> v1 example: adds default badges array if missing, fills empty flags/quests/dex,
 * and converts legacy hour/minute clock to dayCount/minuteOfDay.
 */
export const DEFAULT_MIGRATIONS: Record<number, SaveMigrationFn> = {
  0: (old: unknown): unknown => {
    const raw = (old && typeof old === 'object' ? old : {}) as Record<string, unknown>;
    const player = (raw['player'] && typeof raw['player'] === 'object'
      ? raw['player']
      : {}) as Record<string, unknown>;

    const badges = Array.isArray(player['badges']) ? player['badges'] : [];

    let worldClock = raw['worldClock'] as Record<string, unknown> | undefined;
    if (!worldClock || typeof worldClock['minuteOfDay'] !== 'number') {
      const hour = typeof worldClock?.['hour'] === 'number' ? (worldClock['hour'] as number) : 8;
      const minute = typeof worldClock?.['minute'] === 'number' ? (worldClock['minute'] as number) : 0;
      worldClock = {
        dayCount: 1,
        minuteOfDay: hour * 60 + minute,
      };
    }

    return {
      ...raw,
      player: {
        ...player,
        badges,
      },
      flags: raw['flags'] && typeof raw['flags'] === 'object' ? raw['flags'] : {},
      quests: raw['quests'] && typeof raw['quests'] === 'object' ? raw['quests'] : {},
      dex: raw['dex'] && typeof raw['dex'] === 'object' ? raw['dex'] : {},
      worldClock,
      schemaVersion: 1,
    };
  },
};

// ── Serialization & Deserialization ───────────────────────────────────────────

/** Current active GameState schema version. */
export const CURRENT_SAVE_VERSION = 1;

/**
 * Serializes a {@link GameState} into a JSON envelope string with an integrity checksum.
 *
 * @param state - Complete game state to save.
 */
export function serializeSave(state: GameState): string {
  const payloadStr = JSON.stringify(state);
  const checksum = computeChecksum(payloadStr);

  const envelope: SaveEnvelope = {
    version: state.schemaVersion,
    checksum,
    payload: state,
  };

  return JSON.stringify(envelope);
}

/**
 * Deserializes and validates a save JSON string.
 * Validates integrity checksum, runs applicable version migrations, and validates
 * against {@link GameStateSchema}.
 *
 * @param json - Raw JSON string from storage.
 * @param customMigrations - Optional migration table overrides.
 */
export function deserializeSave(
  json: string,
  customMigrations?: Record<number, SaveMigrationFn>,
): Result<GameState, SaveError> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    return err({
      code: 'ERR_INVALID_JSON',
      message: e instanceof Error ? e.message : 'Invalid JSON string',
    });
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return err({
      code: 'ERR_INVALID_JSON',
      message: 'Save data root must be an object',
    });
  }

  const rawObj = parsed as Record<string, unknown>;

  let rawData: unknown;
  let envelopeVersion: number | undefined;

  // Check if wrapped in SaveEnvelope with checksum
  if ('checksum' in rawObj && 'payload' in rawObj && typeof rawObj['checksum'] === 'string') {
    const payloadStr = JSON.stringify(rawObj['payload']);
    const actualChecksum = computeChecksum(payloadStr);
    if (rawObj['checksum'] !== actualChecksum) {
      return err({
        code: 'ERR_CHECKSUM_MISMATCH',
        expected: rawObj['checksum'],
        actual: actualChecksum,
      });
    }
    rawData = rawObj['payload'];
    if (typeof rawObj['version'] === 'number') {
      envelopeVersion = rawObj['version'];
    }
  } else {
    // Unwrapped or legacy format (e.g. raw v0 save)
    rawData = rawObj;
  }

  // Determine starting schema version
  const rawDataObj = (typeof rawData === 'object' && rawData !== null
    ? rawData
    : {}) as Record<string, unknown>;

  let currentVersion = typeof rawDataObj['schemaVersion'] === 'number'
    ? (rawDataObj['schemaVersion'] as number)
    : (envelopeVersion ?? 0);

  const mergedMigrations: Record<number, SaveMigrationFn> = {
    ...DEFAULT_MIGRATIONS,
    ...(customMigrations ?? {}),
  };

  // Run migration pipeline until CURRENT_SAVE_VERSION
  while (currentVersion < CURRENT_SAVE_VERSION) {
    const migrationFn = mergedMigrations[currentVersion];
    if (!migrationFn) {
      return err({
        code: 'ERR_MIGRATION_FAILED',
        fromVersion: currentVersion,
        message: `No migration defined from version ${currentVersion} to ${currentVersion + 1}`,
      });
    }

    try {
      rawData = migrationFn(rawData);
    } catch (e) {
      return err({
        code: 'ERR_MIGRATION_FAILED',
        fromVersion: currentVersion,
        message: e instanceof Error ? e.message : 'Migration threw an unexpected error',
      });
    }

    const nextObj = (typeof rawData === 'object' && rawData !== null
      ? rawData
      : {}) as Record<string, unknown>;

    currentVersion = typeof nextObj['schemaVersion'] === 'number'
      ? (nextObj['schemaVersion'] as number)
      : currentVersion + 1;
  }

  // Final schema validation
  const validation = GameStateSchema.safeParse(rawData);
  if (!validation.success) {
    return err({
      code: 'ERR_SCHEMA_VALIDATION',
      issues: validation.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`),
    });
  }

  return ok(validation.data);
}

// ── SaveStorage Interface & InMemory Implementation ───────────────────────────

/** Contract for persisting and retrieving raw save strings by slot name. */
export interface SaveStorage {
  /** Reads the save string stored in a specific slot. */
  read(slot: string): Result<string, SaveError>;
  /** Writes a save string to a specific slot. */
  write(slot: string, data: string): Result<void, SaveError>;
  /** Lists all available save slot identifiers. */
  list(): Result<readonly string[], SaveError>;
  /** Deletes the save data at a specific slot. */
  delete(slot: string): Result<void, SaveError>;
}

/** In-memory storage implementation suitable for unit tests and headless environments. */
export class InMemorySaveStorage implements SaveStorage {
  private readonly store = new Map<string, string>();

  read(slot: string): Result<string, SaveError> {
    const data = this.store.get(slot);
    if (data === undefined) {
      return err({ code: 'ERR_SLOT_NOT_FOUND', slot });
    }
    return ok(data);
  }

  write(slot: string, data: string): Result<void, SaveError> {
    this.store.set(slot, data);
    return ok(undefined);
  }

  list(): Result<readonly string[], SaveError> {
    return ok(Array.from(this.store.keys()));
  }

  delete(slot: string): Result<void, SaveError> {
    this.store.delete(slot);
    return ok(undefined);
  }

  /** Clears all stored slots. */
  clear(): void {
    this.store.clear();
  }
}
