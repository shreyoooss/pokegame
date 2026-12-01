import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { CONTENT_HASH } from '@creature/content';
import { loadClientContent, parseClientContentBundle } from './ContentLoader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const bundleFile = path.resolve(__dirname, '..', '..', '..', '..', 'content', 'content.bundle.json');

describe('Client ContentLoader', () => {
  it('loads and validates content.bundle.json matching CONTENT_HASH', async () => {
    const bundleJson = JSON.parse(fs.readFileSync(bundleFile, 'utf8')) as unknown;
    const mockFetch: typeof fetch = async () =>
      ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => bundleJson,
      }) as Response;

    const loaded = await loadClientContent('/content.bundle.json', mockFetch, CONTENT_HASH);
    expect(loaded.hash).toBe(CONTENT_HASH);
    expect(loaded.registry.speciesCount).toBe(12);
    expect(loaded.registry.moveCount).toBe(40);
    expect(loaded.registry.abilityCount).toBe(10);
    expect(loaded.maps.has('town_start')).toBe(true);
  });

  it('fails fast with readable error on content hash mismatch', () => {
    const bundleJson = JSON.parse(fs.readFileSync(bundleFile, 'utf8')) as Record<string, unknown>;
    const tampered = { ...bundleJson, hash: 'deadbeef0000' };

    expect(() => parseClientContentBundle(tampered, CONTENT_HASH)).toThrow(/Content hash mismatch/);
  });

  it('fails fast with readable error when fetch returns HTTP error', async () => {
    const failingFetch: typeof fetch = async () =>
      ({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      }) as Response;

    await expect(loadClientContent('/missing.json', failingFetch)).rejects.toThrow(/HTTP 404/);
  });
});
