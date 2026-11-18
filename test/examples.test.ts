import { describe, expect, it } from 'vitest';
import { createMutanafisoon } from '../src/index';
import { createAsyncStorageAdapter, type AsyncStorageLike } from '../examples/react-native/asyncStorageAdapter';

class FakeAsyncStorage implements AsyncStorageLike {
  map = new Map<string, string>();
  async getItem(k: string) {
    await Promise.resolve();
    return this.map.get(k) ?? null;
  }
  async setItem(k: string, v: string) {
    await Promise.resolve();
    this.map.set(k, v);
  }
  async removeItem(k: string) {
    this.map.delete(k);
  }
}

describe('examples', () => {
  it('React Native AsyncStorage adapter persists and erases', async () => {
    const store = new FakeAsyncStorage();
    const now = () => new Date('2026-11-02T10:00:00Z');
    const a = createMutanafisoon({ storage: createAsyncStorageAdapter(store), now });
    await a.track({ learnerId: 'u_1', type: 'reading.completed', ref: '1' });
    expect([...store.map.keys()]).toEqual(['mutanafisoon:u_1']);
    // A new engine (app restart) reads the same state.
    const b = createMutanafisoon({ storage: createAsyncStorageAdapter(store), now });
    expect((await b.getProgress('u_1')).points).toBe(11);
    await b.erase('u_1');
    expect(store.map.size).toBe(0);
  });

  it('Node example derives pseudonymous learner ids', async () => {
    process.env.MTN_API = 'https://api.test';
    process.env.MTN_KEY = 'mtn_live_' + 'a'.repeat(32);
    const { learnerIdFor } = await import('../examples/node/server');
    const id = learnerIdFor('ahmad@example.com', 'salt');
    expect(id).toMatch(/^u_[0-9a-f]{24}$/);
    expect(id).not.toContain('ahmad');
    expect(learnerIdFor('ahmad@example.com', 'salt')).toBe(id);
  });
});
