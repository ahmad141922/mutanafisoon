/**
 * The charter (الميثاق), enforced in code:
 *  1. No number is ever attributed to reward (أجر / حسنات / ثواب …).
 *  2. No leaderboard or comparison between users (there is no API for it).
 *  3. No point deductions, no medal removal, no fear messages.
 *  4. maxGapDays ≥ 2 and point values ≥ 0.
 *  5. Privacy: pseudonymous learner ids only; references, never Quran text.
 * Hadith texts of the bisharat are quotations and are exempt from rule 1.
 */
import type { MedalDefinition, PointReason } from './types.js';

export class CharterError extends Error {
  readonly code = 'charter_violation';
  constructor(message: string) {
    super(message);
    this.name = 'CharterError';
  }
}

export const DEFAULT_POINTS: Readonly<Record<PointReason, number>> = Object.freeze({
  opened: 1,
  wird: 10,
  istidrak: 5,
  review: 2,
  lesson: 2,
  khatma: 50,
});

/** Normalised Arabic reward stems. */
const AR_TERMS = ['حسنه', 'حسنات', 'حسنت', 'اجر', 'اجور', 'ثواب'];
const AR_PREFIXES = ['وال', 'فال', 'بال', 'كال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك'];
const AR_SUFFIXES = ['كما', 'هما', 'كم', 'كن', 'هم', 'هن', 'نا', 'ها', 'ك', 'ه', 'ي', 'ان', 'ين', 'ا'];
const EN_TERMS = /\b(hasana(?:h|t|at|aat|hs)?|ajrs?|ajers?|ajur|ujur|thawabs?|thawaabs?|sawabs?|sawaabs?)\b/i;

/** Strip tashkeel/tatweel and unify hamza, alef, ta marbuta and alef maqsura. */
export function normalizeArabic(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

function candidates(word: string): string[] {
  const out = new Set<string>([word]);
  const bases = [word];
  // Up to two prefix layers, e.g. "و" + "بال" in "وبالأجر".
  for (let layer = 0, frontier = [word]; layer < 2; layer++) {
    const next: string[] = [];
    for (const w of frontier) {
      for (const p of AR_PREFIXES) {
        if (w.startsWith(p) && w.length - p.length >= 3) next.push(w.slice(p.length));
      }
    }
    bases.push(...next);
    frontier = next;
  }
  for (const b of bases) {
    out.add(b);
    for (const s of AR_SUFFIXES) {
      if (b.endsWith(s) && b.length - s.length >= 3) out.add(b.slice(0, -s.length));
    }
  }
  return [...out];
}

/** Returns the first reward term found in text, or null. */
export function findRewardTerm(text: string): string | null {
  if (typeof text !== 'string' || !text) return null;
  const en = EN_TERMS.exec(text);
  if (en) return en[0];
  const normalized = normalizeArabic(text);
  const words = normalized.split(/[^ء-ي]+/).filter(Boolean);
  const original = text.split(/[^ء-ٰٕٱـ]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    for (const c of candidates(words[i])) {
      if (AR_TERMS.includes(c)) return original[i] ?? words[i];
    }
  }
  return null;
}

/** Throws CharterError if text attributes anything to reward. */
export function assertNoRewardTerm(text: string, where: string): void {
  const term = findRewardTerm(text);
  if (term) {
    throw new CharterError(
      `Charter: "${where}" mentions reward ("${term}"). No number is ever attributed to ajr.`,
    );
  }
}

export interface CharterInput {
  maxGapDays?: number;
  istidrakWindowDays?: number;
  points?: Partial<Record<string, number>>;
  medals?: readonly MedalDefinition[];
  /** Any free texts (labels, titles…) to check. */
  texts?: Record<string, string>;
}

/** Validate configuration against the charter. Throws CharterError. */
export function checkCharter(input: CharterInput): void {
  if (input.maxGapDays !== undefined) {
    if (!Number.isInteger(input.maxGapDays) || input.maxGapDays < 2) {
      throw new CharterError('Charter: maxGapDays must be an integer ≥ 2 (mercy over strictness).');
    }
  }
  if (input.istidrakWindowDays !== undefined) {
    if (!Number.isInteger(input.istidrakWindowDays) || input.istidrakWindowDays < 0) {
      throw new CharterError('istidrakWindowDays must be an integer ≥ 0.');
    }
  }
  for (const [k, v] of Object.entries(input.points ?? {})) {
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      throw new CharterError(`Charter: points.${k} must be ≥ 0 (no deductions).`);
    }
  }
  for (const m of input.medals ?? []) {
    assertNoRewardTerm(m.title, `medal ${m.id} title`);
    assertNoRewardTerm(m.description, `medal ${m.id} description`);
    if (m.en) {
      assertNoRewardTerm(m.en.title, `medal ${m.id} en.title`);
      assertNoRewardTerm(m.en.description, `medal ${m.id} en.description`);
    }
  }
  for (const [k, v] of Object.entries(input.texts ?? {})) {
    assertNoRewardTerm(v, k);
  }
}

/* ---------------------------------------------------------------- privacy */

const LEARNER_ID = /^[\w.:-]{1,128}$/;
const EMAILISH = /@|%40/;

/** Returns an error message, or null when the id is acceptable. */
export function learnerIdProblem(id: unknown): string | null {
  if (typeof id !== 'string' || !LEARNER_ID.test(id)) {
    return 'learnerId must match /^[\\w.:-]{1,128}$/ (a pseudonymous id).';
  }
  if (EMAILISH.test(id)) return 'learnerId must not be an email address.';
  const digits = id.replace(/\D/g, '');
  const phone = 'learnerId looks like a phone number; use a pseudonymous id (e.g. a salted hash "u_7f3a…").';
  if (/^[\d.:-]+$/.test(id) && digits.length >= 7 && digits.length <= 15) return phone;
  // A phone number as a whole segment of a longer id, e.g. "u_0501234567" or "966501234567_x".
  // Digits glued to letters (as in hex hashes) are not segments, so hashes are never flagged.
  const segment = /(?:^|[_:])(\d(?:[.-]?\d)+)(?=$|[_:])/g;
  for (let m = segment.exec(id); m; m = segment.exec(id)) {
    const d = m[1].replace(/\D/g, '');
    // Local format (leading 0) or international without "+" (≤ 12 digits). Longer runs such as
    // 13-digit millisecond timestamps ("user_1731931234567") are allowed.
    if (d.length >= 9 && d.length <= 15 && (d.startsWith('0') || d.length <= 12)) return phone;
  }
  return null;
}
