import { describe, it, expect } from 'vitest';
import {
  serializeSave,
  deserializeSave,
  InMemorySaveStorage,
  computeChecksum,
} from './save.js';
import { createNewGameState } from './gameState.js';
import { createEmptyRegistry } from './registry.js';
import { createRng } from '../rng/rng.js';

describe('Save System', () => {
  const rng = createRng(12345);
  const registry = createEmptyRegistry();

  it('preserves complete round-trip equality across serializeSave and deserializeSave', () => {
    const originalState = createNewGameState('Hero', rng, registry);
    const serialized = serializeSave(originalState);

    const deserializeResult = deserializeSave(serialized);
    expect(deserializeResult.ok).toBe(true);
    if (!deserializeResult.ok) return;

    expect(deserializeResult.value).toEqual(originalState);
  });

  it('rejects corrupted save data when checksum does not match', () => {
    const originalState = createNewGameState('Hero', rng, registry);
    const serialized = serializeSave(originalState);

    // Tamper with serialized JSON string by modifying player money inside payload
    const corrupted = serialized.replace('"money":3000', '"money":999999');
    expect(corrupted).not.toBe(serialized);

    const deserializeResult = deserializeSave(corrupted);
    expect(deserializeResult.ok).toBe(false);
    if (!deserializeResult.ok) {
      expect(deserializeResult.error.code).toBe('ERR_CHECKSUM_MISMATCH');
    }
  });

  it('migrates legacy v0 save to v1 using the migration pipeline', () => {
    // Create a legacy v0 representation (lacking badges array, legacy hour/minute clock, schemaVersion: 0)
    const baseState = createNewGameState('LegacyHero', rng, registry);
    const v0Data: Record<string, unknown> = {
      ...baseState,
      player: {
        ...baseState.player,
        badges: undefined, // missing in v0
      },
      worldClock: {
        hour: 14,
        minute: 30, // legacy clock format
      },
      flags: undefined,
      quests: undefined,
      dex: undefined,
      schemaVersion: 0,
    };

    const payloadStr = JSON.stringify(v0Data);
    const checksum = computeChecksum(payloadStr);
    const v0Envelope = JSON.stringify({
      version: 0,
      checksum,
      payload: v0Data,
    });

    const deserializeResult = deserializeSave(v0Envelope);
    expect(deserializeResult.ok).toBe(true);
    if (!deserializeResult.ok) return;

    const migrated = deserializeResult.value;
    expect(migrated.schemaVersion).toBe(1);
    expect(migrated.player.badges).toEqual([]);
    expect(migrated.worldClock.dayCount).toBe(1);
    expect(migrated.worldClock.minuteOfDay).toBe(14 * 60 + 30); // 870
    expect(migrated.flags).toEqual({});
    expect(migrated.quests).toEqual({});
    expect(migrated.dex).toEqual({});
  });

  it('supports read, write, list, and delete on InMemorySaveStorage', () => {
    const storage = new InMemorySaveStorage();
    const originalState = createNewGameState('Hero', rng, registry);
    const saveStr = serializeSave(originalState);

    // Initial list is empty
    const listRes1 = storage.list();
    expect(listRes1.ok).toBe(true);
    if (listRes1.ok) {
      expect(listRes1.value).toEqual([]);
    }

    // Write to slot1
    const writeRes = storage.write('slot1', saveStr);
    expect(writeRes.ok).toBe(true);

    // Read back slot1
    const readRes = storage.read('slot1');
    expect(readRes.ok).toBe(true);
    if (readRes.ok) {
      expect(readRes.value).toBe(saveStr);
    }

    // List shows slot1
    const listRes2 = storage.list();
    expect(listRes2.ok).toBe(true);
    if (listRes2.ok) {
      expect(listRes2.value).toEqual(['slot1']);
    }

    // Read non-existent slot2 fails with ERR_SLOT_NOT_FOUND
    const missingRes = storage.read('slot2');
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) {
      expect(missingRes.error.code).toBe('ERR_SLOT_NOT_FOUND');
    }

    // Delete slot1
    expect(storage.delete('slot1').ok).toBe(true);
    const listRes3 = storage.list();
    expect(listRes3.ok).toBe(true);
    if (listRes3.ok) {
      expect(listRes3.value).toEqual([]);
    }
  });
});
