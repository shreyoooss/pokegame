/**
 * @module content/bundler
 *
 * Compiles validated raw content data and Tiled maps into a deterministic,
 * minified JSON bundle paired with a SHA-256 `CONTENT_HASH`.
 */
import crypto from 'node:crypto';
import type { RawContentBundle } from '@creature/shared';
import type { CompiledContentBundle } from './bundleTypes.js';
import { loadContentFromDirectory, validateContent } from './validator.js';

export type { CompiledContentBundle };

/**
 * Computes a deterministic SHA-256 hex digest over the bundle payload.
 *
 * @param payload - Bundle data + maps payload before attaching `hash`.
 */
export function computeContentHash(payload: {
  readonly schemaVersion: 1;
  readonly data: RawContentBundle;
  readonly maps: Readonly<Record<string, unknown>>;
}): string {
  const canonicalJson = JSON.stringify(payload);
  return crypto.createHash('sha256').update(canonicalJson, 'utf8').digest('hex');
}

/**
 * Loads and validates all content from `dataDir`, then returns a compiled
 * {@link CompiledContentBundle} with its deterministic SHA-256 hash.
 *
 * @param dataDir - Absolute path to `packages/content/data`.
 */
export function compileContentBundle(dataDir: string): CompiledContentBundle {
  const { input, readErrors } = loadContentFromDirectory(dataDir);
  const res = validateContent(input, readErrors);
  if (!res.ok) {
    const summary = res.error
      .map((d) => `${d.filePath} (${d.pointer}): [${d.code}] ${d.message}`)
      .join('\n');
    throw new Error(`Cannot compile invalid content bundle:\n${summary}`);
  }

  const payload = {
    schemaVersion: 1 as const,
    data: res.value.rawBundle,
    maps: res.value.rawMaps,
  };
  const hash = computeContentHash(payload);

  return {
    schemaVersion: 1,
    hash,
    data: payload.data,
    maps: payload.maps,
  };
}
