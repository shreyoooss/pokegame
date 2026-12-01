/**
 * @module server/content
 *
 * Loads `content.bundle.json` from the filesystem, verifies both `CONTENT_HASH`
 * and a freshly computed SHA-256 digest of the payload, constructs `GameRegistry`,
 * and parses all Tiled maps. Fails fast with a readable error on any issue.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  buildRegistry,
  parseTiledMap,
  type GameRegistry,
  type MapData,
  type MapId,
} from '@creature/shared';
import { CONTENT_HASH } from '@creature/content';
import { computeContentHash } from '@creature/content/node';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ServerContentEnvelopeSchema = z.object({
  schemaVersion: z.literal(1),
  hash: z.string().min(1),
  data: z.object({
    species: z.array(z.unknown()),
    moves: z.array(z.unknown()),
    abilities: z.array(z.unknown()),
    items: z.array(z.unknown()),
    natures: z.array(z.unknown()),
    typeChart: z.unknown(),
  }),
  maps: z.record(z.string(), z.unknown()),
});

/** Validated server-side content container. */
export interface LoadedServerContent {
  readonly hash: string;
  readonly registry: GameRegistry;
  readonly maps: ReadonlyMap<string, MapData>;
}

/**
 * Resolves the default `content.bundle.json` path inside the workspace.
 */
export function resolveDefaultBundlePath(): string {
  return path.resolve(__dirname, '..', '..', 'content', 'content.bundle.json');
}

/**
 * Reads `content.bundle.json` synchronously from disk, validates its SHA-256 hash
 * against `expectedHash` (defaulting to compiled {@link CONTENT_HASH}), and constructs
 * the shared {@link GameRegistry} and parsed maps.
 *
 * @param bundlePath - Optional explicit path to `content.bundle.json`.
 * @param expectedHash - Optional expected SHA-256 hash (defaults to `CONTENT_HASH`).
 * @throws {Error} Fails fast with a descriptive message if missing, tampered, or invalid.
 */
export function loadServerContent(
  bundlePath: string = resolveDefaultBundlePath(),
  expectedHash: string = CONTENT_HASH,
): LoadedServerContent {
  if (!fs.existsSync(bundlePath)) {
    throw new Error(
      `Content bundle not found at '${bundlePath}'. Run 'pnpm --filter @creature/content bundle' first.`,
    );
  }

  let rawJson: unknown;
  try {
    const fileText = fs.readFileSync(bundlePath, 'utf8');
    rawJson = JSON.parse(fileText);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read/parse content bundle at '${bundlePath}': ${msg}`);
  }

  const parsed = ServerContentEnvelopeSchema.safeParse(rawJson);
  if (!parsed.success) {
    const issues = parsed.error.errors
      .map((e) => `${e.path.join('.') || '<root>'}: ${e.message}`)
      .join('; ');
    throw new Error(`Malformed content bundle at '${bundlePath}': ${issues}`);
  }

  const bundle = parsed.data;
  const computedHash = computeContentHash({
    schemaVersion: bundle.schemaVersion,
    data: bundle.data,
    maps: bundle.maps,
  });

  if (computedHash !== bundle.hash) {
    throw new Error(
      `Content bundle integrity check failed at '${bundlePath}': embedded hash '${bundle.hash}' does not match computed SHA-256 '${computedHash}'.`,
    );
  }

  if (expectedHash.length > 0 && bundle.hash !== expectedHash) {
    throw new Error(
      `Content hash mismatch at '${bundlePath}': server expects '${expectedHash}', bundle has '${bundle.hash}'.`,
    );
  }

  const regRes = buildRegistry(bundle.data);
  if (!regRes.ok) {
    const details = regRes.error
      .slice(0, 5)
      .map((e) => `${e.path}: ${e.message}`)
      .join('\n  ');
    throw new Error(
      `Failed to construct GameRegistry from '${bundlePath}' (${regRes.error.length} errors):\n  ${details}`,
    );
  }

  const maps = new Map<string, MapData>();
  for (const [mapId, rawMap] of Object.entries(bundle.maps)) {
    const mapRes = parseTiledMap(rawMap, mapId as MapId);
    if (!mapRes.ok) {
      const details = mapRes.error.map((e) => `[${e.code}] ${e.message}`).join('; ');
      throw new Error(`Failed to parse map '${mapId}' from '${bundlePath}': ${details}`);
    }
    maps.set(mapId, mapRes.value);
  }

  return {
    hash: bundle.hash,
    registry: regRes.value,
    maps,
  };
}
