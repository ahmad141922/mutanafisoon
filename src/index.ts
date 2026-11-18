export { Mutanafisoon, createMutanafisoon, EventError, MAX_EVENT_AGE_DAYS } from './engine.js';
export {
  CharterError,
  DEFAULT_POINTS,
  checkCharter,
  findRewardTerm,
  normalizeArabic,
  learnerIdProblem,
} from './charter.js';
export { BISHARAT, getBishara } from './bisharat-data.js';
export { DEFAULT_MEDALS, medalEarned } from './medals.js';
export { summarizeMudawama } from './mudawama.js';
export { MemoryStorage, LocalStorageAdapter, emptyState } from './storage.js';
export { LABELS_AR, LABELS_EN, formatPointsAr, formatPointsEn, labelsFor, SURAH_NAMES_EN } from './labels.js';
export {
  AYAH_COUNTS,
  TOTAL_AYAT,
  SURAH_NAMES,
  Coverage,
  RefError,
  parseRef,
  mergeSpans,
  covers,
  countAyat,
  completedSurahs,
  surahSpan,
  toGlobal,
  fromGlobal,
} from './quran.js';
export type { Span } from './quran.js';
export { localTime, nightKey, fridayKey, isValidTimeZone, canonicalTimeZone, addDays, daysBetween } from './time.js';
export type { LocalTime, PrayerHours, PrayerTimesFn } from './time.js';
export { createClient, MutanafisoonApiError } from './client.js';
export type { ClientOptions, MutanafisoonClient, TrackResult } from './client.js';
export * from './types.js';

/** «وَفِى ذَٰلِكَ فَلْيَتَنَافَسِ ٱلْمُتَنَـٰفِسُونَ» (المطففين 26) */
export const VERSION = '0.1.0';
