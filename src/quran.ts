/**
 * Quran structure helpers (Hafs ʿan ʿĀṣim, 6236 ayat).
 * Only references are handled here — never Quran text.
 */

/** Number of ayat in each surah, index 0 = surah 1. Sum = 6236. */
export const AYAH_COUNTS: readonly number[] = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

export const TOTAL_AYAT = 6236;
export const SURAH_COUNT = 114;
export const MUSHAF_PAGES = 604;

/** Arabic surah names (used for message placeholders such as {surah}). */
export const SURAH_NAMES: readonly string[] = [
  'الفاتحة', 'البقرة', 'آل عمران', 'النساء', 'المائدة', 'الأنعام', 'الأعراف', 'الأنفال', 'التوبة', 'يونس',
  'هود', 'يوسف', 'الرعد', 'إبراهيم', 'الحجر', 'النحل', 'الإسراء', 'الكهف', 'مريم', 'طه',
  'الأنبياء', 'الحج', 'المؤمنون', 'النور', 'الفرقان', 'الشعراء', 'النمل', 'القصص', 'العنكبوت', 'الروم',
  'لقمان', 'السجدة', 'الأحزاب', 'سبأ', 'فاطر', 'يس', 'الصافات', 'ص', 'الزمر', 'غافر',
  'فصلت', 'الشورى', 'الزخرف', 'الدخان', 'الجاثية', 'الأحقاف', 'محمد', 'الفتح', 'الحجرات', 'ق',
  'الذاريات', 'الطور', 'النجم', 'القمر', 'الرحمن', 'الواقعة', 'الحديد', 'المجادلة', 'الحشر', 'الممتحنة',
  'الصف', 'الجمعة', 'المنافقون', 'التغابن', 'الطلاق', 'التحريم', 'الملك', 'القلم', 'الحاقة', 'المعارج',
  'نوح', 'الجن', 'المزمل', 'المدثر', 'القيامة', 'الإنسان', 'المرسلات', 'النبأ', 'النازعات', 'عبس',
  'التكوير', 'الانفطار', 'المطففين', 'الانشقاق', 'البروج', 'الطارق', 'الأعلى', 'الغاشية', 'الفجر', 'البلد',
  'الشمس', 'الليل', 'الضحى', 'الشرح', 'التين', 'العلق', 'القدر', 'البينة', 'الزلزلة', 'العاديات',
  'القارعة', 'التكاثر', 'العصر', 'الهمزة', 'الفيل', 'قريش', 'الماعون', 'الكوثر', 'الكافرون', 'النصر',
  'المسد', 'الإخلاص', 'الفلق', 'الناس',
];

/** Global index (0-based) of the first ayah of each surah. */
const SURAH_START: number[] = (() => {
  const out: number[] = [];
  let acc = 0;
  for (const n of AYAH_COUNTS) {
    out.push(acc);
    acc += n;
  }
  return out;
})();

/** Inclusive span of global ayah indices [start, end]. */
export type Span = [number, number];

export class RefError extends Error {
  readonly code = 'invalid_ref';
  constructor(message: string) {
    super(message);
    this.name = 'RefError';
  }
}

export function isValidSurah(s: number): boolean {
  return Number.isInteger(s) && s >= 1 && s <= SURAH_COUNT;
}

/** Convert surah:ayah to a 0-based global index. */
export function toGlobal(surah: number, ayah: number): number {
  if (!isValidSurah(surah)) throw new RefError(`Unknown surah ${surah}`);
  const n = AYAH_COUNTS[surah - 1];
  if (!Number.isInteger(ayah) || ayah < 1 || ayah > n) {
    throw new RefError(`Surah ${surah} has ${n} ayat; got ${ayah}`);
  }
  return SURAH_START[surah - 1] + ayah - 1;
}

/** Convert a 0-based global index back to surah:ayah. */
export function fromGlobal(index: number): { surah: number; ayah: number } {
  if (!Number.isInteger(index) || index < 0 || index >= TOTAL_AYAT) {
    throw new RefError(`Ayah index out of range: ${index}`);
  }
  let lo = 0;
  let hi = SURAH_COUNT - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (SURAH_START[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return { surah: lo + 1, ayah: index - SURAH_START[lo] + 1 };
}

/** Span of a whole surah. */
export function surahSpan(surah: number): Span {
  if (!isValidSurah(surah)) throw new RefError(`Unknown surah ${surah}`);
  const start = SURAH_START[surah - 1];
  return [start, start + AYAH_COUNTS[surah - 1] - 1];
}

const INT = /^\d{1,4}$/;
/** Comma-separated parts allowed in one reference (keeps per-event work bounded). */
export const MAX_REF_PARTS = 20;

function parsePoint(text: string): { surah: number; ayah?: number } {
  const parts = text.split(':');
  if (parts.length > 2 || !parts.every((p) => INT.test(p))) {
    throw new RefError(`Malformed reference "${text}"`);
  }
  const surah = Number(parts[0]);
  if (!isValidSurah(surah)) throw new RefError(`Unknown surah ${surah}`);
  if (parts.length === 1) return { surah };
  return { surah, ayah: Number(parts[1]) };
}

function parsePart(part: string): Span {
  const dash = part.split('-');
  if (dash.length > 2) throw new RefError(`Malformed reference "${part}"`);
  const a = parsePoint(dash[0].trim());
  if (dash.length === 1) {
    if (a.ayah === undefined) return surahSpan(a.surah);
    const g = toGlobal(a.surah, a.ayah);
    return [g, g];
  }
  const rawEnd = dash[1].trim();
  if (a.ayah === undefined) {
    throw new RefError(`A range must start with surah:ayah ("${part}")`);
  }
  const start = toGlobal(a.surah, a.ayah);
  let end: number;
  if (rawEnd.includes(':')) {
    const b = parsePoint(rawEnd);
    end = toGlobal(b.surah, b.ayah as number);
  } else {
    if (!INT.test(rawEnd)) throw new RefError(`Malformed reference "${part}"`);
    end = toGlobal(a.surah, Number(rawEnd));
  }
  if (end < start) throw new RefError(`Reversed range "${part}"`);
  return [start, end];
}

/**
 * Parse a reference into merged spans.
 * Accepts "2:255", "2:1-20", "2:280-3:10", "67", and lists "32, 67" (also "،").
 */
export function parseRef(ref: string): Span[] {
  if (typeof ref !== 'string') throw new RefError('Reference must be a string');
  const trimmed = ref.trim();
  if (!trimmed || trimmed.length > 500) throw new RefError('Empty or too long reference');
  const parts = trimmed.split(/[,،]/).map((p) => p.trim());
  if (parts.some((p) => !p)) throw new RefError(`Malformed reference "${ref}"`);
  if (parts.length > MAX_REF_PARTS) throw new RefError(`At most ${MAX_REF_PARTS} parts per reference`);
  return mergeSpans(parts.map((p) => parsePart(p.replace(/\s+/g, ''))));
}

/** Sort and merge overlapping or adjacent spans. */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const sorted = spans
    .filter((s) => Array.isArray(s) && s.length === 2 && s[0] <= s[1])
    .map((s) => [s[0], s[1]] as Span)
    .sort((x, y) => x[0] - y[0]);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1] + 1) last[1] = Math.max(last[1], s[1]);
    else out.push(s);
  }
  return out;
}

/** Remove a span from merged spans. */
export function subtractSpan(spans: readonly Span[], cut: Span): Span[] {
  const out: Span[] = [];
  for (const [a, b] of spans) {
    if (b < cut[0] || a > cut[1]) {
      out.push([a, b]);
      continue;
    }
    if (a < cut[0]) out.push([a, cut[0] - 1]);
    if (b > cut[1]) out.push([cut[1] + 1, b]);
  }
  return out;
}

/** Does the merged span list fully cover [start, end]? */
export function covers(spans: readonly Span[], target: Span, alreadyMerged = false): boolean {
  for (const [a, b] of alreadyMerged ? spans : mergeSpans(spans)) {
    if (a <= target[0] && b >= target[1]) return true;
  }
  return false;
}

/** Does any span intersect [start, end]? */
export function intersects(spans: readonly Span[], target: Span): boolean {
  return spans.some(([a, b]) => a <= target[1] && b >= target[0]);
}

/** Total number of distinct ayat in a span list. */
export function countAyat(spans: readonly Span[]): number {
  return mergeSpans(spans).reduce((n, [a, b]) => n + (b - a + 1), 0);
}

/** Surahs fully covered by the spans, ascending. Linear in spans + 114. */
export function completedSurahs(spans: readonly Span[]): number[] {
  const merged = mergeSpans(spans);
  const out: number[] = [];
  let i = 0;
  for (let s = 1; s <= SURAH_COUNT && i < merged.length; s++) {
    const [a, b] = surahSpan(s);
    while (i < merged.length && merged[i][1] < a) i++;
    if (i < merged.length && merged[i][0] <= a && merged[i][1] >= b) out.push(s);
  }
  return out;
}

/** Surahs touched (fully or partly) by the spans. */
export function touchedSurahs(spans: readonly Span[]): number[] {
  const set = new Set<number>();
  for (const [a, b] of mergeSpans(spans)) {
    const first = fromGlobal(a).surah;
    const last = fromGlobal(b).surah;
    for (let s = first; s <= last; s++) set.add(s);
  }
  return [...set].sort((x, y) => x - y);
}

/* ---------------------------------------------------------------- base64 */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[b0 >> 2] + B64[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? B64[b2 & 63] : '=';
  }
  return out;
}

export function base64ToBytes(text: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
  let bit = 0;
  let acc = 0;
  let j = 0;
  for (let i = 0; i < clean.length && j < length; i++) {
    acc = (acc << 6) | B64.indexOf(clean[i]);
    bit += 6;
    if (bit >= 8) {
      bit -= 8;
      out[j++] = (acc >> bit) & 0xff;
    }
  }
  return out;
}

/* -------------------------------------------------------------- Coverage */

/** Khatma coverage as a 6236-bit set, serialised as base64. */
export class Coverage {
  private readonly bits: Uint8Array;
  private filled: number;

  constructor(serialised?: string) {
    const len = Math.ceil(TOTAL_AYAT / 8);
    this.bits = serialised ? base64ToBytes(serialised, len) : new Uint8Array(len);
    // Clear any stray bits beyond the last ayah.
    const extra = len * 8 - TOTAL_AYAT;
    if (extra > 0) this.bits[len - 1] &= 0xff >> extra;
    this.filled = 0;
    for (const b of this.bits) this.filled += popcount(b);
  }

  has(index: number): boolean {
    return (this.bits[index >> 3] & (1 << (index & 7))) !== 0;
  }

  /** Mark spans as read; returns how many ayat were newly covered. */
  add(spans: readonly Span[]): number {
    let added = 0;
    for (const [a, b] of spans) {
      for (let i = Math.max(0, a); i <= Math.min(TOTAL_AYAT - 1, b); i++) {
        const mask = 1 << (i & 7);
        if ((this.bits[i >> 3] & mask) === 0) {
          this.bits[i >> 3] |= mask;
          added++;
        }
      }
    }
    this.filled += added;
    return added;
  }

  get count(): number {
    return this.filled;
  }

  get isComplete(): boolean {
    return this.filled >= TOTAL_AYAT;
  }

  /** Percent covered, 0..100 with one decimal. */
  get percent(): number {
    return Math.floor((this.filled / TOTAL_AYAT) * 1000) / 10;
  }

  clear(): void {
    this.bits.fill(0);
    this.filled = 0;
  }

  toString(): string {
    return bytesToBase64(this.bits);
  }
}

function popcount(b: number): number {
  let n = 0;
  while (b) {
    n += b & 1;
    b >>= 1;
  }
  return n;
}
