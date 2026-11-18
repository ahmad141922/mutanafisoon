import type { MudawamaSummary } from './types.js';
import { dayFromNumber, dayNumber } from './time.js';

/** Insert a day number into merged inclusive ranges. Returns false if already present. */
export function addKeptDay(ranges: [number, number][], day: number): boolean {
  for (const [a, b] of ranges) if (day >= a && day <= b) return false;
  ranges.push([day, day]);
  ranges.sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  ranges.length = 0;
  ranges.push(...merged);
  return true;
}

export function isKept(ranges: readonly [number, number][], day: number): boolean {
  return ranges.some(([a, b]) => day >= a && day <= b);
}

/**
 * Summarise constancy from kept-day ranges.
 * A run breaks only when the gap between two kept days exceeds maxGapDays
 * (gap = difference of their dates, so consecutive days have gap 1).
 */
export function summarizeMudawama(
  ranges: readonly [number, number][],
  today: string,
  maxGapDays: number,
): MudawamaSummary {
  let keptDays = 0;
  let run = 0;
  let longest = 0;
  let prevEnd: number | null = null;
  for (const [a, b] of ranges) {
    const len = b - a + 1;
    keptDays += len;
    if (prevEnd !== null && a - prevEnd <= maxGapDays) run += len;
    else run = len;
    if (run > longest) longest = run;
    prevEnd = b;
  }
  const lastKeptDay = prevEnd === null ? null : dayFromNumber(prevEnd);
  const active = prevEnd !== null && dayNumber(today) - prevEnd <= maxGapDays;
  return { keptDays, currentRun: run, longestRun: longest, lastKeptDay, active };
}
