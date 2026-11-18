import type { LearnerState, StorageAdapter } from './types.js';
import { Coverage } from './quran.js';

export type { StorageAdapter };

export function emptyState(createdAt: string): LearnerState {
  return {
    v: 1,
    createdAt,
    points: 0,
    days: {},
    kept: [],
    counters: {},
    awarded: {},
    medals: {},
    bisharat: { last: {}, shown: 0 },
    sessions: {},
    coverage: new Coverage().toString(),
    seenIds: {},
  };
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** In-memory storage (tests, servers that persist elsewhere). */
export class MemoryStorage implements StorageAdapter {
  private readonly map = new Map<string, LearnerState>();
  get(id: string): LearnerState | null {
    const s = this.map.get(id);
    return s ? clone(s) : null;
  }
  set(id: string, state: LearnerState): void {
    this.map.set(id, clone(state));
  }
  delete(id: string): void {
    this.map.delete(id);
  }
  /** Ids currently stored (for tests and erasure audits). */
  keys(): string[] {
    return [...this.map.keys()];
  }
}

interface WebStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Browser localStorage (or any Web Storage-like object). */
export class LocalStorageAdapter implements StorageAdapter {
  private readonly store: WebStorageLike;
  constructor(
    private readonly prefix = 'mutanafisoon:',
    store?: WebStorageLike,
  ) {
    const s = store ?? (globalThis as { localStorage?: WebStorageLike }).localStorage;
    if (!s) throw new Error('LocalStorageAdapter: no localStorage available');
    this.store = s;
  }
  get(id: string): LearnerState | null {
    const raw = this.store.getItem(this.prefix + id);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LearnerState;
    } catch {
      return null;
    }
  }
  set(id: string, state: LearnerState): void {
    this.store.setItem(this.prefix + id, JSON.stringify(state));
  }
  delete(id: string): void {
    this.store.removeItem(this.prefix + id);
  }
}
