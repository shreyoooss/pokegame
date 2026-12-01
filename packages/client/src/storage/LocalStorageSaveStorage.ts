/**
 * @module storage/LocalStorageSaveStorage
 *
 * Browser localStorage implementation of the SaveStorage interface.
 * Safely persists and loads save game data with graceful error handling
 * when storage quota is exceeded or storage is disabled.
 */
import type { SaveStorage, SaveError, Result } from '@creature/shared';
import { ok, err } from '@creature/shared';

/**
 * Persists save files to the browser's `window.localStorage`.
 */
export class LocalStorageSaveStorage implements SaveStorage {
  private readonly prefix: string;

  /**
   * @param prefix - Key prefix for localStorage items (defaults to `'creature_rpg_save_'`).
   */
  constructor(prefix = 'creature_rpg_save_') {
    this.prefix = prefix;
  }

  read(slot: string): Result<string, SaveError> {
    try {
      const key = this.prefix + slot;
      const data = window.localStorage.getItem(key);
      if (data === null) {
        return err({ code: 'ERR_SLOT_NOT_FOUND', slot });
      }
      return ok(data);
    } catch (e) {
      return err({
        code: 'ERR_STORAGE_UNAVAILABLE',
        message: e instanceof Error ? e.message : 'localStorage read failed',
      });
    }
  }

  write(slot: string, data: string): Result<void, SaveError> {
    try {
      const key = this.prefix + slot;
      window.localStorage.setItem(key, data);
      return ok(undefined);
    } catch (e) {
      return err({
        code: 'ERR_STORAGE_WRITE_FAILED',
        message: e instanceof Error ? e.message : 'localStorage write failed',
      });
    }
  }

  list(): Result<readonly string[], SaveError> {
    try {
      const slots: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(this.prefix)) {
          slots.push(key.slice(this.prefix.length));
        }
      }
      return ok(slots);
    } catch (e) {
      return err({
        code: 'ERR_STORAGE_UNAVAILABLE',
        message: e instanceof Error ? e.message : 'localStorage list failed',
      });
    }
  }

  delete(slot: string): Result<void, SaveError> {
    try {
      const key = this.prefix + slot;
      window.localStorage.removeItem(key);
      return ok(undefined);
    } catch (e) {
      return err({
        code: 'ERR_STORAGE_UNAVAILABLE',
        message: e instanceof Error ? e.message : 'localStorage delete failed',
      });
    }
  }
}
