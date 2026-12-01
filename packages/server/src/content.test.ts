import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { CONTENT_HASH } from '@creature/content';
import { loadServerContent, resolveDefaultBundlePath } from './content.js';

describe('Server ContentLoader', () => {
  it('loads compiled bundle from disk, verifies SHA-256 and constructs GameRegistry', () => {
    const content = loadServerContent(resolveDefaultBundlePath(), CONTENT_HASH);
    expect(content.hash).toBe(CONTENT_HASH);
    expect(content.registry.speciesCount).toBe(12);
    expect(content.registry.moveCount).toBe(40);
    expect(content.registry.abilityCount).toBe(10);
    expect(content.maps.size).toBe(2);
  });

  it('fails fast when bundle hash mismatches or file is missing', () => {
    expect(() => loadServerContent('/nonexistent/bundle.json')).toThrow(/not found/i);

    expect(() => loadServerContent(resolveDefaultBundlePath(), '00000000mismatch')).toThrow(
      /Content hash mismatch/,
    );

    // Tamper payload on a temporary copy while leaving original hash
    const tmpFile = path.join(os.tmpdir(), `tampered-bundle-${Date.now()}.json`);
    const raw = JSON.parse(fs.readFileSync(resolveDefaultBundlePath(), 'utf8')) as {
      hash: string;
      schemaVersion: number;
      data: { species: unknown[] };
      maps: Record<string, unknown>;
    };
    raw.data.species = [];
    fs.writeFileSync(tmpFile, JSON.stringify(raw), 'utf8');

    try {
      expect(() => loadServerContent(tmpFile, CONTENT_HASH)).toThrow(/integrity check failed/i);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  });
});
