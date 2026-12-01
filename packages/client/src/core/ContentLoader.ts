/**
 * @module client/core/ContentLoader
 *
 * Loads compiled `content.bundle.json` over HTTP (`fetch`), verifies `CONTENT_HASH`,
 * validates all maps via `parseTiledMap`, and constructs a `GameRegistry`.
 * Fails fast with a clear, readable error if fetching, hash checking, or parsing fails.
 */
import {
  buildRegistry,
  parseTiledMap,
  type GameRegistry,
  type MapData,
  type MapId,
  type RawContentBundle,
} from '@creature/shared';
import { CONTENT_HASH } from '@creature/content';

// ── Envelope Type Narrowing ───────────────────────────────────────────────────

interface ContentBundleEnvelope {
  readonly schemaVersion: 1;
  readonly hash: string;
  readonly data: RawContentBundle;
  readonly maps: Readonly<Record<string, unknown>>;
}

function validateBundleEnvelope(raw: unknown): ContentBundleEnvelope {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Invalid content bundle structure: expected JSON object at root');
  }
  const obj = raw as Record<string, unknown>;
  if (obj['schemaVersion'] !== 1) {
    throw new Error(
      `Invalid content bundle schemaVersion: expected 1, got ${String(obj['schemaVersion'])}`,
    );
  }
  if (typeof obj['hash'] !== 'string' || obj['hash'].length === 0) {
    throw new Error('Invalid content bundle structure: missing non-empty hash string');
  }

  const data = obj['data'];
  if (typeof data !== 'object' || data === null) {
    throw new Error('Invalid content bundle structure: missing data object');
  }
  const dataObj = data as Record<string, unknown>;
  for (const key of ['species', 'moves', 'abilities', 'items', 'natures'] as const) {
    if (!Array.isArray(dataObj[key])) {
      throw new Error(`Invalid content bundle structure: data.${key} must be an array`);
    }
  }
  if (dataObj['typeChart'] === undefined || typeof dataObj['typeChart'] !== 'object' || dataObj['typeChart'] === null) {
    throw new Error('Invalid content bundle structure: data.typeChart must be an object');
  }

  const maps = obj['maps'];
  if (typeof maps !== 'object' || maps === null || Array.isArray(maps)) {
    throw new Error('Invalid content bundle structure: maps must be a record object');
  }

  return {
    schemaVersion: 1,
    hash: obj['hash'],
    data: {
      species: dataObj['species'] as readonly unknown[],
      moves: dataObj['moves'] as readonly unknown[],
      abilities: dataObj['abilities'] as readonly unknown[],
      items: dataObj['items'] as readonly unknown[],
      natures: dataObj['natures'] as readonly unknown[],
      typeChart: dataObj['typeChart'],
    },
    maps: maps as Readonly<Record<string, unknown>>,
  };
}

/** Loaded, verified runtime content container for the Phaser client. */
export interface LoadedClientContent {
  readonly hash: string;
  readonly registry: GameRegistry;
  readonly maps: ReadonlyMap<string, MapData>;
}

// ── Parsers & Loaders ─────────────────────────────────────────────────────────

/**
 * Validates a raw parsed JSON bundle, verifies its hash against `expectedHash`,
 * constructs the `GameRegistry`, and parses all bundled maps.
 *
 * @param raw - Unknown JSON parsed from `content.bundle.json`.
 * @param expectedHash - Expected SHA-256 hash (defaults to compiled `CONTENT_HASH`).
 * @throws {Error} Fails fast with a readable error message on any mismatch or schema issue.
 */
export function parseClientContentBundle(
  raw: unknown,
  expectedHash: string = CONTENT_HASH,
): LoadedClientContent {
  const bundle = validateBundleEnvelope(raw);
  if (expectedHash.length > 0 && bundle.hash !== expectedHash) {
    throw new Error(
      `Content hash mismatch: client expects '${expectedHash}', bundle has '${bundle.hash}'. Rebuild or refresh content bundle.`,
    );
  }

  const regRes = buildRegistry(bundle.data);
  if (!regRes.ok) {
    const details = regRes.error
      .slice(0, 5)
      .map((e) => `${e.path}: ${e.message}`)
      .join('\n  ');
    throw new Error(
      `Failed to build GameRegistry from content bundle (${regRes.error.length} errors):\n  ${details}`,
    );
  }

  const maps = new Map<string, MapData>();
  for (const [mapId, rawMap] of Object.entries(bundle.maps)) {
    const mapRes = parseTiledMap(rawMap, mapId as MapId);
    if (!mapRes.ok) {
      const details = mapRes.error.map((e) => `[${e.code}] ${e.message}`).join('; ');
      throw new Error(`Failed to parse map '${mapId}' from bundle: ${details}`);
    }
    maps.set(mapId, mapRes.value);
  }

  return {
    hash: bundle.hash,
    registry: regRes.value,
    maps,
  };
}

/**
 * Fetches `content.bundle.json` and constructs {@link LoadedClientContent}.
 *
 * @param url - Bundle URL (defaults to `'/content.bundle.json'`).
 * @param fetchFn - Optional fetch implementation for testing.
 * @param expectedHash - Optional expected hash override (defaults to `CONTENT_HASH`).
 */
export async function loadClientContent(
  url = '/content.bundle.json',
  fetchFn: typeof fetch = fetch,
  expectedHash: string = CONTENT_HASH,
): Promise<LoadedClientContent> {
  let response: Response;
  try {
    response = await fetchFn(url);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`Network error fetching content bundle at '${url}': ${msg}`);
  }

  if (!response.ok) {
    throw new Error(
      `Failed to load content bundle from '${url}': HTTP ${response.status} ${response.statusText}`,
    );
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse JSON from '${url}': ${msg}`);
  }

  return parseClientContentBundle(json, expectedHash);
}
