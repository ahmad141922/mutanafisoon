// What does the SAME reader see under a classic streak and under Mutanafisoon?
// This is a simulation of the rules, not a study of people: reading days are drawn at
// random with a fixed seed, and the system shown does not change the reader's behaviour.
// Usage: npm run build && node bench/streaks.mjs [readers]
import { MemoryStorage, createMutanafisoon } from '../dist/index.js';

const READERS = Number(process.argv[2] ?? 1000);
const DAYS = 90;
const START = Date.UTC(2026, 0, 1, 10);

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

async function scenario(adherence, makeUp) {
  const rnd = prng(20261220);
  const rows = [];
  for (let r = 0; r < READERS; r++) {
    let now = START;
    const engine = createMutanafisoon({ storage: new MemoryStorage(), now: () => new Date(now), bisharat: { enabled: false } });
    const learnerId = `r_${r}`;
    await engine.track({ learnerId, type: 'wird.set', wird: { amount: 5, unit: 'ayat' } });
    const row = { read: 0, classicResets: 0, ourResets: 0, classicEnd: 0, ourEnd: 0, made: 0, medalsLost: 0 };
    let classic = 0;
    let ours = 0;
    let missed = false;
    let medals = 0;
    for (let d = 0; d < DAYS; d++) {
      now = START + d * 86_400_000;
      const reads = rnd() < adherence;
      const doubles = rnd() < makeUp;
      if (!reads) {
        if (classic > 0) row.classicResets++;
        classic = 0;
        missed = true;
        continue;
      }
      row.read++;
      classic++;
      const out = await engine.track({ learnerId, type: 'reading.completed', ref: missed && doubles ? '2:1-10' : '2:1-5' });
      row.made += out.filter((x) => x.type === 'istidrak').length;
      missed = false;
      const p = await engine.getProgress(learnerId);
      if (p.mudawama.currentRun < ours) row.ourResets++;
      ours = p.mudawama.currentRun;
      const n = Object.keys(p.medals).length;
      if (n < medals) row.medalsLost++;
      medals = n;
    }
    const p = await engine.getProgress(learnerId);
    row.classicEnd = classic;
    row.ourEnd = p.mudawama.active ? p.mudawama.currentRun : 0;
    if (!p.mudawama.active && ours > 0) row.ourResets++; // a gap still open on day 90 counts too
    rows.push(row);
  }
  const col = (k) => avg(rows.map((x) => x[k]));
  return {
    'reads on': `${adherence * 100}% of days`,
    'doubles after a miss': `${makeUp * 100}%`,
    'days read': col('read').toFixed(1),
    'classic: resets': col('classicResets').toFixed(1),
    'ours: resets': col('ourResets').toFixed(2),
    'classic: run on day 90': col('classicEnd').toFixed(1),
    'ours: run on day 90': col('ourEnd').toFixed(1),
    'ours: never reset': `${((100 * rows.filter((x) => x.ourResets === 0).length) / READERS).toFixed(1)}%`,
    'classic: never reset': `${((100 * rows.filter((x) => x.classicResets === 0).length) / READERS).toFixed(1)}%`,
    'days made up': col('made').toFixed(1),
    'medals lost': col('medalsLost'),
  };
}

console.log(`${READERS} simulated readers, ${DAYS} days, default settings (maxGapDays 3)`);
for (const [a, m] of [[0.9, 0], [0.8, 0], [0.7, 0], [0.6, 0], [0.8, 0.3], [0.7, 0.3]]) console.log(await scenario(a, m));
