// Cost of one event, size of the stored state after a year, and retry safety.
// Usage: npm run build && node bench/speed.mjs [apiBaseUrl]
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { LocalStorageAdapter, createMutanafisoon } from '../dist/index.js';

// An in-memory stand-in for localStorage: the adapter still serialises to JSON on every write.
function fakeLocalStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), bytes: () => [...m.values()].reduce((a, v) => a + Buffer.byteLength(v), 0) };
}
const q = (xs, p) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const ms = (xs) => ({ n: xs.length, p50: `${q(xs, 0.5).toFixed(3)} ms`, p95: `${q(xs, 0.95).toFixed(3)} ms`, p99: `${q(xs, 0.99).toFixed(3)} ms` });
const START = Date.UTC(2026, 0, 1, 10);

/** A reader who opens the mushaf, reads, reviews and takes a lesson every day for a year. */
async function year() {
  let now = START;
  const ls = fakeLocalStorage();
  globalThis.localStorage = ls;
  const engine = createMutanafisoon({ storage: new LocalStorageAdapter(), now: () => new Date(now), timeZone: 'Africa/Cairo' });
  const learnerId = 'u_year';
  await engine.track({ learnerId, type: 'wird.set', wird: { amount: 20, unit: 'ayat' } });
  const first = [];
  const last = [];
  let page = 0;
  for (let d = 0; d < 365; d++) {
    now = START + d * 86_400_000;
    const s = (page++ % 114) + 1;
    const events = [
      { type: 'mushaf.opened' },
      { type: 'reading.completed', ref: String(s), id: `read-${d}` },
      { type: 'review.completed', ref: '2:1-20', id: `rev-${d}` },
      { type: 'lesson.completed', id: `les-${d}` },
    ];
    for (const e of events) {
      const t = performance.now();
      await engine.track({ learnerId, ...e });
      const dt = performance.now() - t;
      if (d >= 10 && d < 40) first.push(dt);
      if (d >= 335) last.push(dt);
    }
  }
  return { first, last, bytes: ls.bytes(), progress: await engine.getProgress(learnerId) };
}

await year(); // warm-up
const y = await year();
console.log('one event, first month :', ms(y.first));
console.log('one event, 12th month  :', ms(y.last));
console.log('state after a year     :', `${(y.bytes / 1024).toFixed(1)} KB for ${365 * 4 + 1} events, ${y.progress.mudawama.keptDays} kept days`);

const js = readFileSync(new URL('../dist/mutanafisoon.global.js', import.meta.url));
console.log('browser bundle         :', `${(js.length / 1024).toFixed(1)} KB, ${(gzipSync(js).length / 1024).toFixed(1)} KB gzipped`);

// Retries: the app did not hear back and sends the same reading again (half of the wird each time).
for (const withId of [true, false]) {
  let wrong = 0;
  for (let i = 0; i < 1000; i++) {
    globalThis.localStorage = fakeLocalStorage();
    const engine = createMutanafisoon({ storage: new LocalStorageAdapter(), now: () => new Date(START) });
    const learnerId = `u_${i}`;
    await engine.track({ learnerId, type: 'wird.set', wird: { amount: 10, unit: 'ayat' } });
    const e = { learnerId, type: 'reading.completed', ref: '2:1-5', ...(withId ? { id: 'evt-1' } : {}) };
    await engine.track(e);
    await engine.track(e);
    if ((await engine.getProgress(learnerId)).today.wirdDone) wrong++;
  }
  console.log(`resent event, ${withId ? 'with id   ' : 'without id'}:`, `${wrong} of 1000 half-wirds wrongly counted as kept`);
}

const base = process.argv[2];
if (base) {
  const t = [];
  for (let i = 0; i < 31; i++) {
    const s = performance.now();
    const r = await fetch(`${base}/v1/health`);
    await r.arrayBuffer();
    if (i) t.push(performance.now() - s); // skip the first: connection set-up
  }
  console.log('network round trip only:', ms(t), '(GET /v1/health, no work on the server)');
}
