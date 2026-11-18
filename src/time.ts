/** Time helpers. All "days" are local calendar dates "YYYY-MM-DD" in the learner's zone. */

export interface LocalTime {
  /** Local calendar date, YYYY-MM-DD. */
  day: string;
  /** Hour 0..23. */
  hour: number;
  minute: number;
  /** 0 = Sunday … 5 = Friday, 6 = Saturday. */
  weekday: number;
}

/** Hours (local, fractional, 0..24) of maghrib and fajr for a given day. */
export interface PrayerHours {
  maghrib: number;
  fajr: number;
}

export type PrayerTimesFn = (day: string, timeZone: string) => PrayerHours | null | undefined;

export interface NightWindow {
  /** Fallback start hour (default 18). */
  nightStartHour: number;
  /** Fallback end hour (default 5). */
  nightEndHour: number;
  /** Optional provider that wins over the fixed hours. */
  prayerTimes?: PrayerTimesFn;
  timeZone: string;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    if (fmtCache.size >= 256) fmtCache.clear(); // bounded, whatever callers pass
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

/** Canonical IANA name ("africa/cairo" → "Africa/Cairo"), or null if unknown. */
export function canonicalTimeZone(timeZone: unknown): string | null {
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 64) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** True when the runtime knows this IANA time zone. */
export function isValidTimeZone(timeZone: unknown): timeZone is string {
  return canonicalTimeZone(timeZone) !== null;
}

/** Local date, hour and weekday of an instant in a time zone (via Intl). */
export function localTime(at: Date, timeZone: string): LocalTime {
  const parts: Record<string, string> = {};
  for (const p of formatter(timeZone).formatToParts(at)) parts[p.type] = p.value;
  const hour = Number(parts.hour) % 24;
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour,
    minute: Number(parts.minute),
    weekday: WEEKDAYS[parts.weekday] ?? 0,
  };
}

const DAY_MS = 86_400_000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a YYYY-MM-DD string. */
export function dayNumber(day: string): number {
  const m = DAY_RE.exec(day);
  if (!m) throw new RangeError(`Bad day "${day}"`);
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS);
}

export function dayFromNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(day: string, delta: number): string {
  return dayFromNumber(dayNumber(day) + delta);
}

/** b - a in whole days. */
export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}

function hoursFor(day: string, w: NightWindow): PrayerHours {
  if (w.prayerTimes) {
    const p = w.prayerTimes(day, w.timeZone);
    if (
      p &&
      Number.isFinite(p.maghrib) &&
      Number.isFinite(p.fajr) &&
      p.maghrib > 0 &&
      p.maghrib < 24 &&
      p.fajr >= 0 &&
      p.fajr < p.maghrib
    ) {
      return { maghrib: p.maghrib, fajr: p.fajr };
    }
  }
  return { maghrib: w.nightStartHour, fajr: w.nightEndHour };
}

/**
 * Key of the night an instant belongs to: the date of its evening.
 * Returns null during the day.
 */
export function nightKey(lt: LocalTime, w: NightWindow): string | null {
  const h = lt.hour + lt.minute / 60;
  const today = hoursFor(lt.day, w);
  if (h >= today.maghrib) return lt.day;
  if (h < today.fajr) return addDays(lt.day, -1);
  return null;
}

/**
 * Key (Friday's date) of the Friday window: from Thursday's maghrib to Friday's maghrib.
 * Returns null outside it.
 */
export function fridayKey(lt: LocalTime, w: NightWindow): string | null {
  const h = lt.hour + lt.minute / 60;
  const { maghrib } = hoursFor(lt.day, w);
  if (lt.weekday === 4 && h >= maghrib) return addDays(lt.day, 1);
  if (lt.weekday === 5 && h < maghrib) return lt.day;
  return null;
}
