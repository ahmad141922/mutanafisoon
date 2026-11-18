/** Regression tests for the issues found in the self-review. */
import { describe, expect, it } from 'vitest';
import {
  CharterError,
  MemoryStorage,
  completedSurahs,
  createMutanafisoon,
  findRewardTerm,
  learnerIdProblem,
  parseRef,
  canonicalTimeZone,
  type Recognition,
} from '../src/index';

const L = 'u_1';

describe('CPU bounds', () => {
  it('completedSurahs stays linear on a fragmented reading pattern', () => {
    const spans = Array.from({ length: 3118 }, (_, i) => [i * 2, i * 2] as [number, number]);
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) completedSurahs(spans);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(completedSurahs([[0, 6235]])).toHaveLength(114);
    expect(completedSurahs(parseRef('1, 3, 114'))).toEqual([1, 3, 114]);
  });

  it('limits parts per reference', () => {
    expect(() => parseRef(Array.from({ length: 21 }, (_, i) => `2:${i * 2 + 1}`).join(','))).toThrow(/At most/);
  });

  it('a fragmented learner state stays fast per event', async () => {
    let now = new Date('2026-11-02T10:00:00Z');
    const e = createMutanafisoon({ now: () => now });
    for (let k = 0; k < 40; k++) {
      const ref = Array.from({ length: 20 }, (_, i) => `2:${((k * 20 + i) % 143) * 2 + 1}`).join(',');
      await e.track({ learnerId: L, type: 'reading.completed', ref });
    }
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) await e.track({ learnerId: L, type: 'reading.completed', ref: '1:1' });
    expect(performance.now() - t0).toBeLessThan(1500);
    now = new Date(now);
  });
});

describe('wird.set ordering', () => {
  it('a late, older wird.set does not replace a newer one or move setAt back', async () => {
    const now = new Date('2026-11-10T10:00:00Z');
    const e = createMutanafisoon({ now: () => now });
    await e.track({ learnerId: L, type: 'wird.set', wird: { amount: 10, unit: 'ayat' } });
    await e.track({ learnerId: L, type: 'wird.set', wird: { amount: 5, unit: 'ayat' }, at: '2026-11-04T10:00:00Z' });
    const p = await e.getProgress(L);
    expect(p.wird).toMatchObject({ amount: 10, setAt: '2026-11-10' });
    const r = await e.track({ learnerId: L, type: 'reading.completed', ref: '2:1-40' });
    expect(r.filter((x) => x.type === 'istidrak')).toEqual([]);
  });

  it('wird amounts are whole numbers ≥ 1', async () => {
    const e = createMutanafisoon();
    await expect(e.track({ learnerId: L, type: 'wird.set', wird: { amount: 0.01, unit: 'ayat' } })).rejects.toThrow();
    await expect(e.track({ learnerId: L, type: 'wird.set', wird: { amount: 1.5, unit: 'pages' } })).rejects.toThrow();
  });
});

describe('time zone pinning', () => {
  it('switching zones back and forth cannot mint extra days', async () => {
    const storage = new MemoryStorage();
    const now = new Date('2026-11-10T11:00:00Z');
    let points = 0;
    for (const tz of ['Etc/GMT+12', 'UTC', 'Etc/GMT-14']) {
      const e = createMutanafisoon({ storage, timeZone: tz, now: () => now });
      await e.track({ learnerId: L, type: 'reading.completed', ref: '1' });
      points = (await e.getProgress(L)).points;
    }
    expect(points).toBe(11);
    const st = await createMutanafisoon({ storage }).exportState(L);
    expect(st!.kept).toHaveLength(1);
    expect(st!.timeZone).toBe('Etc/GMT+12');
  });

  it('a travelling learner switches zone after 24 h', async () => {
    const storage = new MemoryStorage();
    await createMutanafisoon({ storage, timeZone: 'Africa/Cairo', now: () => new Date('2026-11-10T10:00:00Z') }).track({ learnerId: L, type: 'mushaf.opened' });
    await createMutanafisoon({ storage, timeZone: 'Asia/Jakarta', now: () => new Date('2026-11-11T11:00:00Z') }).track({ learnerId: L, type: 'mushaf.opened' });
    expect((await createMutanafisoon({ storage }).exportState(L))!.timeZone).toBe('Asia/Jakarta');
  });

  it('canonicalises zone names', () => {
    expect(canonicalTimeZone('africa/cairo')).toBe('Africa/Cairo');
    expect(canonicalTimeZone('Nowhere/X')).toBeNull();
  });
});

describe('charter on every generated text', () => {
  it('rejects reward terms in any label function', () => {
    expect(() => createMutanafisoon({ labels: { wirdKept: () => 'لك أجر 10 حسنات' } })).toThrow(CharterError);
    expect(() => createMutanafisoon({ labels: { pointsWord: (n) => `${n} حسنة` } })).toThrow(CharterError);
  });

  it('catches double prefixes and English plurals', () => {
    for (const t of ['وبالأجر', 'فللثواب', 'ajrs', 'thawabs']) expect(findRewardTerm(t), t).not.toBeNull();
  });

  it('checks at runtime too (e.g. data-dependent labels)', async () => {
    const e = createMutanafisoon({ labels: { surahComplete: (name) => (name === 'الملك' ? 'لك أجر عظيم' : `أتممت ${name}`) } });
    await expect(e.track({ learnerId: L, type: 'reading.completed', ref: '67' })).rejects.toThrow(CharterError);
  });
});

describe('idempotency window', () => {
  it('remembers ids by date, beyond 500 events', async () => {
    const e = createMutanafisoon({ now: () => new Date('2026-11-10T10:00:00Z') });
    await e.track({ learnerId: L, type: 'lesson.completed', id: 'first' });
    for (let i = 0; i < 600; i++) await e.track({ learnerId: L, type: 'mushaf.opened', id: `o${i}` });
    const r: Recognition[] = await e.track({ learnerId: L, type: 'lesson.completed', id: 'first' });
    expect(r).toEqual([]);
  });
});

describe('phone numbers inside ids', () => {
  it.each(['u_0501234567', '966501234567_x', 'app:01012345678'])('rejects %s', (id) => {
    expect(learnerIdProblem(id)).not.toBeNull();
  });
  it.each(['u_7f3a1234567890bcde', 'u_12345', 'app:42', 'u_' + 'a1'.repeat(12), 'smoke_1795004201181'])('accepts %s', (id) => {
    expect(learnerIdProblem(id)).toBeNull();
  });
});
