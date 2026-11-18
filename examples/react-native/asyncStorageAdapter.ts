/**
 * React Native: persist learner state with AsyncStorage.
 *
 *   import AsyncStorage from '@react-native-async-storage/async-storage';
 *   import { createMutanafisoon } from '@tajweedoo/mutanafisoon';
 *   import { createAsyncStorageAdapter } from './asyncStorageAdapter';
 *
 *   export const engine = createMutanafisoon({
 *     storage: createAsyncStorageAdapter(AsyncStorage),
 *     timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
 *     locale: 'ar',
 *   });
 *
 * Note: Intl time-zone support needs Hermes with Intl (RN ≥ 0.70) — check
 * `isValidTimeZone(tz)` and fall back to "UTC" if your build lacks it.
 */
import type { LearnerState, StorageAdapter } from '../../src/index.js';

/** The subset of AsyncStorage this adapter needs. */
export interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function createAsyncStorageAdapter(store: AsyncStorageLike, prefix = 'mutanafisoon:'): StorageAdapter {
  return {
    async get(learnerId) {
      const raw = await store.getItem(prefix + learnerId);
      if (!raw) return null;
      try {
        return JSON.parse(raw) as LearnerState;
      } catch {
        return null;
      }
    },
    async set(learnerId, state) {
      await store.setItem(prefix + learnerId, JSON.stringify(state));
    },
    async delete(learnerId) {
      await store.removeItem(prefix + learnerId);
    },
  };
}
