import { describe, expect, it } from 'vitest';
import {
  CharterError,
  EventError,
  MemoryStorage,
  createMutanafisoon,
  type MutanafisoonOptions,
  type Recognition,
} from '../src/index';

/** A controllable clock: times are given as local ISO strings in UTC. */
function setup(opts: MutanafisoonOptions = {}, start = '2026-11-02T10:00:00Z') {
  let now = new Date(start);
  const storage = new MemoryStorage();
  const engine = createMutanafisoon({ storage, now: () => now, ...opts });
  return {
    engine,
    storage,
    at(iso: string) {
      now = new Date(iso);
    },
    nextDay(days = 1) {
      now = new Date(now.getTime() + days * 86_400_000);
    },
  };
}
const types = (r: Recognition[]) => r.map((x) => x.type);
const bisharat = (r: Recognition[]) => r.filter((x) => x.type === 'bishara').map((x) => (x as { id: string }).id);
const L = 'u_1';

describe('points', () => {
  it('opening the mushaf gives +1 once a day', async () => {
    const t = setup();
    const r1 = await t.engine.track({ learnerId: L, type: 'mushaf.opened' });
    expect(r1).toContainEqual(expect.objectContaining({ type: 'points', reason: 'opened', points: 1 }));
    const r2 = await t.engine.track({ learnerId: L, type: 'mushaf.opened' });
    expect(types(r2)).not.toContain('points');
    expect((await t.engine.getProgress(L)).points).toBe(1);
  });

  it('formats Arabic counts', async () => {
    const { formatPointsAr } = await import('../src/labels');
    expect(formatPointsAr(1)).toBe('1 نقطة');
    expect(formatPointsAr(2)).toBe('نقطتان');
    expect(formatPointsAr(3)).toBe('3 نقاط');
    expect(formatPointsAr(10)).toBe('10 نقاط');
    expect(formatPointsAr(11)).toBe('11 نقطة');
    expect(formatPointsAr(50)).toBe('50 نقطة');
  });

  it('can be switched off entirely without changing anything else the reader sees', async () => {
    const off = { opened: 0, wird: 0, istidrak: 0, review: 0, lesson: 0, khatma: 0 };
    const shown = setup();
    const hidden = setup({ points: off });
    for (const ref of ['2:1-5', '67', '2:255']) {
      const a = await shown.engine.track({ learnerId: L, type: 'reading.completed', ref });
      const b = await hidden.engine.track({ learnerId: L, type: 'reading.completed', ref });
      expect(types(b)).not.toContain('points');
      expect(b).toEqual(a.filter((x) => x.type !== 'points'));
      shown.nextDay();
      hidden.nextDay();
    }
    const [p, q] = [await shown.engine.getProgress(L), await hidden.engine.getProgress(L)];
    expect(q.points).toBe(0);
    expect(q.mudawama).toEqual(p.mudawama);
    expect(q.medals).toEqual(p.medals);
  });

  it('points never decrease', async () => {
    const t = setup();
    let last = 0;
    for (let d = 0; d < 20; d++) {
      if (d % 3) await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1' });
      const p = (await t.engine.getProgress(L)).points;
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
      t.nextDay();
    }
  });
});

describe('wird and mudawama', () => {
  it('any reading keeps the default wird', async () => {
    const t = setup();
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', pages: 1 });
    expect(types(r)).toContain('wird-kept');
    expect(r).toContainEqual(expect.objectContaining({ type: 'points', reason: 'wird', points: 10 }));
    const p = await t.engine.getProgress(L);
    expect(p.wird.isDefault).toBe(true);
    expect(p.today).toMatchObject({ opened: true, pages: 1, wirdDone: true, wirdProgress: 1 });
    expect(p.mudawama).toMatchObject({ keptDays: 1, currentRun: 1 });
    expect(p.medals.map((m) => m.id)).toContain('first-wird');
  });

  it('a chosen wird must be met; progress is partial until then', async () => {
    const t = setup();
    await t.engine.track({ learnerId: L, type: 'wird.set', wird: { amount: 10, unit: 'ayat' } });
    const r1 = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:1-5' });
    expect(types(r1)).not.toContain('wird-kept');
    expect((await t.engine.getProgress(L)).today.wirdProgress).toBe(0.5);
    const r2 = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:6-10' });
    expect(types(r2)).toContain('wird-kept');
  });

  it('run breaks only when the gap between kept days exceeds maxGapDays', async () => {
    const t = setup({ maxGapDays: 3 });
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1' }); // day 0
    t.nextDay(3); // gap 3 → allowed
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1' });
    let p = await t.engine.getProgress(L);
    expect(p.mudawama).toMatchObject({ keptDays: 2, currentRun: 2 });
    t.nextDay(4); // gap 4 → new run, keptDays still grows
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1' });
    expect(types(r)).toContain('welcome-back');
    p = await t.engine.getProgress(L);
    expect(p.mudawama).toMatchObject({ keptDays: 3, currentRun: 1, longestRun: 2 });
  });

  it('welcomes back without any reproach or deduction', async () => {
    const t = setup();
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1' });
    const before = (await t.engine.getProgress(L)).points;
    t.nextDay(30);
    const r = await t.engine.track({ learnerId: L, type: 'mushaf.opened' });
    const w = r.find((x) => x.type === 'welcome-back')!;
    expect(w.message).toMatch(/^أهلًا بعودتك/);
    expect((await t.engine.getProgress(L)).points).toBeGreaterThan(before);
    expect((await t.engine.getProgress(L)).medals.length).toBeGreaterThan(0);
  });

  it('wird-kept-week bishara fires when keptDays is a multiple of 7', async () => {
    const t = setup({ bisharat: { perDay: 3 } });
    let seen: string[] = [];
    for (let d = 0; d < 7; d++) {
      seen = bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', pages: 1 }));
      t.nextDay();
    }
    expect(seen).toContain('adwamuha');
    expect((await t.engine.getProgress(L)).medals.map((m) => m.id)).toContain('kept-7');
  });
});

describe('istidrak', () => {
  it('double the wird makes up the nearest missed day after setAt (+5 each)', async () => {
    const t = setup();
    await t.engine.track({ learnerId: L, type: 'wird.set', wird: { amount: 5, unit: 'ayat' } }); // day 0
    t.nextDay(); // day 1 kept
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:1-5' });
    t.nextDay(3); // day 2,3 missed; day 4 reads triple
    let p = await t.engine.getProgress(L);
    expect(p.canMakeUp).toEqual(['2026-11-05', '2026-11-04']);
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:6-20' });
    const ist = r.filter((x) => x.type === 'istidrak').map((x) => (x as { day: string }).day);
    expect(ist).toEqual(['2026-11-05', '2026-11-04']);
    expect(r.filter((x) => x.type === 'points' && x.reason === 'istidrak')).toHaveLength(2);
    p = await t.engine.getProgress(L);
    expect(p.mudawama).toMatchObject({ keptDays: 4, currentRun: 4 });
    expect(p.medals.map((m) => m.id)).toContain('istidrak-1');
    expect(p.canMakeUp).toEqual([]);
  });

  it('never makes up the day the wird was set or days before it', async () => {
    const t = setup();
    await t.engine.track({ learnerId: L, type: 'wird.set', wird: { amount: 5, unit: 'ayat' } });
    t.nextDay();
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:1-20' });
    expect(types(r)).not.toContain('istidrak');
  });

  it('does not apply to the default wird', async () => {
    const t = setup();
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1' });
    t.nextDay(2);
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2' });
    expect(types(r)).not.toContain('istidrak');
  });

  it('respects the istidrak window', async () => {
    const t = setup({ istidrakWindowDays: 1 });
    await t.engine.track({ learnerId: L, type: 'wird.set', wird: { amount: 1, unit: 'pages' } });
    t.nextDay(3);
    const p = await t.engine.getProgress(L);
    expect(p.canMakeUp).toEqual(['2026-11-04']);
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', pages: 5 });
    expect(r.filter((x) => x.type === 'istidrak')).toHaveLength(1);
  });
});

describe('validation and idempotency', () => {
  it('rejects bad input', async () => {
    const t = setup();
    await expect(t.engine.track({ learnerId: 'a@b.co', type: 'mushaf.opened' })).rejects.toThrow(EventError);
    await expect(t.engine.track({ learnerId: L, type: 'nope' } as never)).rejects.toThrow(/Unknown event/);
    await expect(t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:300' })).rejects.toThrow();
    await expect(t.engine.track({ learnerId: L, type: 'reading.completed', pages: 605 })).rejects.toThrow();
    await expect(t.engine.track({ learnerId: L, type: 'reading.completed', minutes: 1441 })).rejects.toThrow();
    await expect(t.engine.track({ learnerId: L, type: 'wird.set', wird: { amount: 0, unit: 'ayat' } })).rejects.toThrow();
    await expect(t.engine.track({ learnerId: L, type: 'memorization.verified' } as never)).rejects.toThrow();
    await expect(t.engine.track({ learnerId: L, type: 'mushaf.opened', at: '2027-01-01T00:00:00Z' })).rejects.toThrow(/future/);
    await expect(t.engine.track({ learnerId: L, type: 'mushaf.opened', at: '2026-10-01T00:00:00Z' })).rejects.toThrow(/older/);
  });

  it('resolves to [] for invalid events when strict = false', async () => {
    const warnings: string[] = [];
    const t = setup({ strict: false, onWarning: (m) => warnings.push(m) });
    expect(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:999' })).toEqual([]);
    expect(warnings).toHaveLength(1);
  });

  it('ignores duplicate event ids', async () => {
    const t = setup();
    const e = { learnerId: L, type: 'lesson.completed' as const, id: 'evt-1' };
    expect((await t.engine.track(e)).length).toBeGreaterThan(0);
    expect(await t.engine.track(e)).toEqual([]);
    t.nextDay();
    expect(await t.engine.track(e)).toEqual([]);
  });

  it('processes a learner’s events in order even when fired concurrently', async () => {
    const t = setup();
    await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        t.engine.track({ learnerId: L, type: 'reading.completed', ref: `2:${i + 1}` }),
      ),
    );
    const p = await t.engine.getProgress(L);
    expect(p.today.ayat).toBe(30);
    expect(p.points).toBe(11);
  });

  it('erases a learner completely', async () => {
    const t = setup();
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1' });
    await t.engine.erase(L);
    expect(t.storage.keys()).toEqual([]);
    expect((await t.engine.getProgress(L)).points).toBe(0);
  });

  it('validates options', () => {
    expect(() => createMutanafisoon({ timeZone: 'Mars/Olympus' })).toThrow();
    expect(() => createMutanafisoon({ bisharat: { perDay: 4 } })).toThrow();
    expect(() => createMutanafisoon({ maxGapDays: 1 })).toThrow(CharterError);
  });
});

describe('surahs, khatma and medals', () => {
  it('detects surah completion across sessions', async () => {
    const t = setup({ bisharat: { perDay: 3 } });
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '36:1-40' });
    t.nextDay();
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '36:41-83' });
    expect(r).toContainEqual(expect.objectContaining({ type: 'surah-complete', surah: 36, name: 'يس' }));
    expect(bisharat(r)).toContain('shafian');
  });

  it('alternates zahrawain and baqarah-house on Baqarah completions', async () => {
    const t = setup();
    const r1 = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2' });
    const z = r1.find((x) => x.type === 'bishara' && x.id === 'zahrawain') as { message: string };
    expect(z.message).toContain('أتممتَ سورة البقرة');
    expect((await t.engine.getProgress(L)).medals.map((m) => m.id)).toContain('baqarah');
    t.nextDay();
    const r2 = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2' });
    expect(bisharat(r2)).toContain('baqarah-house');
    t.nextDay();
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '3' }))).toContain('zahrawain');
  });

  it('completes a khatma and resets coverage', async () => {
    const t = setup();
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '1:1-114:6' });
    expect(r).toContainEqual(expect.objectContaining({ type: 'khatma', count: 1 }));
    expect(r).toContainEqual(expect.objectContaining({ type: 'points', reason: 'khatma', points: 50 }));
    const p = await t.engine.getProgress(L);
    expect(p.khatma).toEqual({ completed: 1, currentPercent: 0 });
    expect(p.medals.map((m) => m.id)).toContain('khatma-1');
  });

  it('review and lesson give +2 once a day and their bisharat', async () => {
    const t = setup();
    const r = await t.engine.track({ learnerId: L, type: 'review.completed', ref: '67' });
    expect(r).toContainEqual(expect.objectContaining({ type: 'points', reason: 'review', points: 2 }));
    const l = await t.engine.track({ learnerId: L, type: 'lesson.completed' });
    expect(l).toContainEqual(expect.objectContaining({ type: 'points', reason: 'lesson', points: 2 }));
  });

  it('custom medals and includeDefaultMedals: false', async () => {
    const t = setup({
      includeDefaultMedals: false,
      medals: [{ id: 'halaqa-3', title: 'ثلاث حلقات', description: 'حضرت ثلاث حلقات', counter: 'halaqa', threshold: 3 }],
    });
    for (let i = 0; i < 3; i++) await t.engine.track({ learnerId: L, type: 'halaqa.attended' });
    const p = await t.engine.getProgress(L);
    expect(p.medals.map((m) => m.id)).toEqual(['halaqa-3']);
  });
});

describe('bisharat rules', () => {
  it('shows the most specific first, at most perDay a day, honouring cooldowns', async () => {
    const t = setup({ bisharat: { perDay: 2 } });
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '67, 112' });
    // candidates: mulk (30), ikhlas (60), harf (90) → only two most specific
    expect(bisharat(r)).toEqual(['mulk', 'ikhlas']);
    const r2 = await t.engine.track({ learnerId: L, type: 'lesson.completed' });
    expect(bisharat(r2)).toEqual([]);
    t.nextDay();
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '112' }))).toEqual(['harf']);
  });

  it('can be disabled entirely or by id', async () => {
    const off = setup({ bisharat: { enabled: false } });
    expect(bisharat(await off.engine.track({ learnerId: L, type: 'reading.completed', ref: '67' }))).toEqual([]);
    const some = setup({ bisharat: { disabled: ['halaqa'] } });
    expect(bisharat(await some.engine.track({ learnerId: L, type: 'halaqa.attended' }))).toEqual([]);
  });

  it('carries hadith, takhrij and source with each bishara', async () => {
    const t = setup();
    const r = await t.engine.track({ learnerId: L, type: 'lesson.completed' });
    const b = r.find((x) => x.type === 'bishara')!;
    expect(b).toMatchObject({ id: 'khayrukum', takhrij: 'البخاري 5027' });
    expect((b as { sourceUrl: string }).sourceUrl).toMatch(/^https:/);
  });

  it('struggle: struggled or ≥ 3 corrections', async () => {
    const t = setup();
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'practice.completed', corrections: 2 }))).toEqual([]);
    expect(bisharat(await t.engine.track({ learnerId: 'u_2', type: 'practice.completed', corrections: 3 }))).toEqual(['yatataatau']);
    expect(bisharat(await t.engine.track({ learnerId: 'u_3', type: 'practice.completed', struggled: true }))).toEqual(['yatataatau']);
  });

  it('kahf-memorized for the first or last ten ayat', async () => {
    const t = setup();
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'memorization.verified', ref: '18:1-9' }))).toEqual([]);
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'memorization.verified', ref: '18:101-110' }))).toEqual(['kahf-memorized']);
  });

  it('kursi at bedtime, sajda+mulk at bedtime suppresses mulk', async () => {
    const t = setup({ bisharat: { perDay: 3 } }, '2026-11-02T22:00:00Z');
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:255', mode: 'bedtime' }))).toContain('kursi-bedtime');
    // Across two events of the same bedtime session.
    const s = setup({ bisharat: { disabled: ['harf', 'shafian'] } }, '2026-11-02T22:00:00Z');
    await s.engine.track({ learnerId: L, type: 'reading.completed', ref: '32', mode: 'bedtime' });
    const r = await s.engine.track({ learnerId: L, type: 'reading.completed', ref: '67', mode: 'bedtime' });
    expect(bisharat(r)).toEqual(['sajda-mulk']);
    // Without bedtime mode, al-Mulk gets its own bishara.
    const m = setup({}, '2026-11-02T22:00:00Z');
    expect(bisharat(await m.engine.track({ learnerId: L, type: 'reading.completed', ref: '32, 67' }))).toContain('mulk');
  });

  it('khawatim within one night (across midnight)', async () => {
    const t = setup({}, '2026-11-02T23:30:00Z');
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:285' });
    t.at('2026-11-03T01:00:00Z');
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:286' }))).toContain('khawatim');
  });

  it('khawatim needs night time', async () => {
    const t = setup({}, '2026-11-02T12:00:00Z');
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:285-286' }))).not.toContain('khawatim');
  });

  it('qiyam needs mode qiyam, night, and ≥ 10 ayat in the night', async () => {
    const t = setup({}, '2026-11-03T02:00:00Z');
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '73:1-6', mode: 'qiyam' }))).not.toContain('qiyam');
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '73:7-10', mode: 'qiyam' }))).toContain('qiyam');
    const day = setup({}, '2026-11-03T12:00:00Z');
    expect(bisharat(await day.engine.track({ learnerId: L, type: 'reading.completed', ref: '73:1-20', mode: 'qiyam' }))).not.toContain('qiyam');
  });

  it('kahf-friday from Thursday maghrib to Friday maghrib, counted once per Friday', async () => {
    // 2026-11-05 is a Thursday.
    const t = setup({ bisharat: { perDay: 3 } }, '2026-11-05T19:00:00Z');
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '18:1-50' });
    t.at('2026-11-06T10:00:00Z');
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '18:51-110' });
    expect(bisharat(r)).toContain('kahf-friday');
    expect(bisharat(r)).not.toContain('shafian');
    t.at('2026-11-06T16:00:00Z');
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '18' });
    const st = await t.engine.exportState(L);
    expect(st!.counters['kahf-friday']).toBe(1);
    // After Friday maghrib it is no longer the Friday window.
    const late = setup({}, '2026-11-06T19:00:00Z');
    expect(bisharat(await late.engine.track({ learnerId: L, type: 'reading.completed', ref: '18' }))).not.toContain('kahf-friday');
  });

  it('uses the learner time zone for days and nights', async () => {
    // 21:30 UTC = 23:30 Cairo (UTC+2 in November) → night; 22:30 UTC = 00:30 next day in Cairo.
    const t = setup({ timeZone: 'Africa/Cairo' }, '2026-11-02T21:30:00Z');
    await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:285' });
    t.at('2026-11-02T22:30:00Z');
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:286' });
    expect(bisharat(r)).toContain('khawatim');
    expect((await t.engine.getProgress(L)).today.day).toBe('2026-11-03');
  });

  it('prayerTimes wins over fixed night hours', async () => {
    const t = setup({ prayerTimes: () => ({ maghrib: 16.5, fajr: 4.75 }) }, '2026-11-02T17:00:00Z');
    expect(bisharat(await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:285-286' }))).toContain('khawatim');
    const fixed = setup({}, '2026-11-02T17:00:00Z');
    expect(bisharat(await fixed.engine.track({ learnerId: L, type: 'reading.completed', ref: '2:285-286' }))).not.toContain('khawatim');
  });
});

describe('locale', () => {
  it('English texts for points, medals, istidrak and welcome; bisharat stay Arabic', async () => {
    const t = setup({ locale: 'en' });
    const r = await t.engine.track({ learnerId: L, type: 'reading.completed', ref: '112' });
    const pts = r.find((x) => x.type === 'points')!;
    expect(pts.message).toBe('+1 point — Opened the mushaf');
    const medal = r.find((x) => x.type === 'medal')!;
    expect(medal).toMatchObject({ title: 'The Beginning' });
    expect(r.find((x) => x.type === 'surah-complete')).toMatchObject({ name: 'al-Ikhlas' });
    const b = r.find((x) => x.type === 'bishara')!;
    expect(b.message).toMatch(/[؀-ۿ]/);
    t.nextDay(10);
    const w = (await t.engine.track({ learnerId: L, type: 'mushaf.opened' })).find((x) => x.type === 'welcome-back')!;
    expect(w.message).toMatch(/^Welcome back/);
    expect((await t.engine.getProgress(L)).pointsLabel).toMatch(/points$/);
  });

  it('rejects unknown locales', () => {
    expect(() => createMutanafisoon({ locale: 'fr' as never })).toThrow();
  });
});
