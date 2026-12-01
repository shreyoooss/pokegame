import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LocalStorageSaveStorage } from './LocalStorageSaveStorage.js';

function createMockLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('LocalStorageSaveStorage', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    (globalThis as { window?: { localStorage: Storage } }).window = {
      localStorage: createMockLocalStorage(),
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('writes, reads, lists, and deletes prefixed save slots', () => {
    const storage = new LocalStorageSaveStorage('test_save_');

    expect(storage.write('slot1', '{"ok":true}').ok).toBe(true);
    expect(storage.write('slot2', '{"ok":false}').ok).toBe(true);

    const readRes = storage.read('slot1');
    expect(readRes.ok).toBe(true);
    if (readRes.ok) {
      expect(readRes.value).toBe('{"ok":true}');
    }

    const listRes = storage.list();
    expect(listRes.ok).toBe(true);
    if (listRes.ok) {
      expect(listRes.value).toEqual(['slot1', 'slot2']);
    }

    expect(storage.delete('slot1').ok).toBe(true);
    const missing = storage.read('slot1');
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe('ERR_SLOT_NOT_FOUND');
    }
  });

  it('returns ERR_STORAGE_WRITE_FAILED when localStorage throws', () => {
    (globalThis as { window?: { localStorage: Storage } }).window = {
      localStorage: {
        ...createMockLocalStorage(),
        setItem() {
          throw new Error('QuotaExceededError');
        },
      },
    };

    const storage = new LocalStorageSaveStorage();
    const res = storage.write('slot1', 'data');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('ERR_STORAGE_WRITE_FAILED');
    }
  });
});
