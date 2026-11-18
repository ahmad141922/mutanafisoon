import type { Span } from './quran.js';
import type { PrayerTimesFn } from './time.js';

export type Locale = 'ar' | 'en';
export type WirdUnit = 'ayat' | 'pages' | 'minutes';
export type ReadingMode = 'bedtime' | 'qiyam';

export interface Wird {
  amount: number;
  unit: WirdUnit;
}

export interface StoredWird extends Wird {
  /** Local day the learner set it. */
  setAt: string;
  /** Instant it was set (ISO); older wird.set events are ignored. */
  setAtTs?: string;
}

/* ------------------------------------------------------------------ events */

interface EventBase {
  /** Pseudonymous id: /^[\w.:-]{1,128}$/, never an email or phone number. */
  learnerId: string;
  /** Optional idempotency key; repeated ids are ignored. */
  id?: string;
  /** ISO timestamp; defaults to now. */
  at?: string | Date;
}

export interface MushafOpenedEvent extends EventBase {
  type: 'mushaf.opened';
}
export interface ReadingCompletedEvent extends EventBase {
  type: 'reading.completed';
  ref?: string;
  pages?: number;
  minutes?: number;
  mode?: ReadingMode;
}
export interface WirdSetEvent extends EventBase {
  type: 'wird.set';
  wird: Wird;
}
export interface ReviewCompletedEvent extends EventBase {
  type: 'review.completed';
  ref?: string;
  pages?: number;
  minutes?: number;
}
export interface LessonCompletedEvent extends EventBase {
  type: 'lesson.completed';
}
export interface PracticeCompletedEvent extends EventBase {
  type: 'practice.completed';
  struggled?: boolean;
  corrections?: number;
}
export interface MemorizationVerifiedEvent extends EventBase {
  type: 'memorization.verified';
  ref: string;
}
export interface HalaqaAttendedEvent extends EventBase {
  type: 'halaqa.attended';
  groupId?: string;
}

export type MutanafisoonEvent =
  | MushafOpenedEvent
  | ReadingCompletedEvent
  | WirdSetEvent
  | ReviewCompletedEvent
  | LessonCompletedEvent
  | PracticeCompletedEvent
  | MemorizationVerifiedEvent
  | HalaqaAttendedEvent;

export type EventType = MutanafisoonEvent['type'];

/* ------------------------------------------------------------- recognitions */

export type PointReason = 'opened' | 'wird' | 'istidrak' | 'review' | 'lesson' | 'khatma';

export interface PointsRecognition {
  type: 'points';
  reason: PointReason;
  points: number;
  /** Total after this award. */
  total: number;
  label: string;
  message: string;
}
export interface WirdKeptRecognition {
  type: 'wird-kept';
  day: string;
  keptDays: number;
  message: string;
}
export interface IstidrakRecognition {
  type: 'istidrak';
  /** The missed day that is now kept. */
  day: string;
  message: string;
}
export interface MedalRecognition {
  type: 'medal';
  id: string;
  title: string;
  description: string;
  message: string;
}
export interface WelcomeRecognition {
  type: 'welcome-back';
  gapDays: number;
  message: string;
}
export interface SurahCompleteRecognition {
  type: 'surah-complete';
  surah: number;
  name: string;
  message: string;
}
export interface KhatmaRecognition {
  type: 'khatma';
  count: number;
  message: string;
}
export interface BisharaRecognition {
  type: 'bishara';
  id: string;
  message: string;
  hadith: string;
  takhrij: string;
  sourceUrl: string;
}

export type Recognition =
  | PointsRecognition
  | WirdKeptRecognition
  | IstidrakRecognition
  | MedalRecognition
  | WelcomeRecognition
  | SurahCompleteRecognition
  | KhatmaRecognition
  | BisharaRecognition;

/* ---------------------------------------------------------------- bisharat */

export type BisharaTrigger =
  | 'daily-reading'
  | 'wird-kept-week'
  | 'review'
  | 'struggle'
  | 'lesson'
  | 'surah-complete'
  | 'zahrawain'
  | 'baqarah-house'
  | 'khawatim-night'
  | 'kursi-bedtime'
  | 'sajda-mulk-bedtime'
  | 'mulk'
  | 'kahf-friday'
  | 'kahf-memorized'
  | 'ikhlas'
  | 'qiyam'
  | 'halaqa';

export interface Bishara {
  id: string;
  row: number;
  trigger: BisharaTrigger;
  /** Smaller = more specific, shown first. */
  priority: number;
  cooldownDays: number;
  message: string;
  hadith: string;
  takhrij: string;
  sourceUrl: string;
  status: 'accepted';
}

/* ------------------------------------------------------------------ medals */

export interface MedalDefinition {
  id: string;
  title: string;
  description: string;
  /** Counter name, e.g. "kept", "opened", "istidrak", "surah:2", "kahf-friday". */
  counter: string;
  threshold: number;
  /** Optional English texts used when locale = "en". */
  en?: { title: string; description: string };
}

export interface EarnedMedal {
  id: string;
  title: string;
  description: string;
  earnedAt: string;
}

/* ------------------------------------------------------------------- state */

export interface DayRecord {
  opened: boolean;
  ayat: number;
  pages: number;
  minutes: number;
  /** Has any reading/review happened today. */
  read: boolean;
  /** Istidraks granted from today's surplus. */
  istidrakUsed: number;
}

export interface SessionRecord {
  spans: Span[];
  ayat: number;
  /** Last local day it was touched (for cleanup). */
  touched: string;
}

export interface LearnerState {
  v: 1;
  createdAt: string;
  points: number;
  wird?: StoredWird;
  /** Recent days only. */
  days: Record<string, DayRecord>;
  /** Kept days as merged inclusive ranges of day numbers. */
  kept: [number, number][];
  /** Monotonic counters (never decrease). */
  counters: Record<string, number>;
  /** `${reason}:${day}` → true for points already granted (recent only). */
  awarded: Record<string, true>;
  medals: Record<string, string>;
  bisharat: { last: Record<string, string>; day?: string; shown: number };
  sessions: Record<string, SessionRecord>;
  /** Khatma coverage bitset (base64). */
  coverage: string;
  lastActiveDay?: string;
  /** Learner's pinned IANA zone (changes at most once per 24 h). */
  timeZone?: string;
  timeZoneSince?: string;
  /** Recent event ids → local day seen. */
  seenIds: Record<string, string>;
}

/* ---------------------------------------------------------------- progress */

export interface MudawamaSummary {
  /** Days the wird was kept (or made up). Never decreases. */
  keptDays: number;
  /** Kept days in the current chain (breaks only if a gap between kept days > maxGapDays). */
  currentRun: number;
  longestRun: number;
  lastKeptDay: string | null;
  /** True while today is still within maxGapDays of the last kept day. */
  active: boolean;
}

export interface Progress {
  learnerId: string;
  points: number;
  pointsLabel: string;
  wird: Wird & { setAt: string | null; isDefault: boolean };
  today: {
    day: string;
    opened: boolean;
    ayat: number;
    pages: number;
    minutes: number;
    wirdDone: boolean;
    /** 0..1 */
    wirdProgress: number;
  };
  mudawama: MudawamaSummary;
  /** Missed days that a surplus today could still make up (most recent first). */
  canMakeUp: string[];
  medals: EarnedMedal[];
  khatma: { completed: number; currentPercent: number };
}

/* ----------------------------------------------------------------- options */

export interface StorageAdapter {
  get(learnerId: string): Promise<LearnerState | null | undefined> | LearnerState | null | undefined;
  set(learnerId: string, state: LearnerState): Promise<void> | void;
  delete(learnerId: string): Promise<void> | void;
}

export interface Labels {
  points: Record<PointReason, string>;
  pointsWord: (n: number) => string;
  wirdKept: (keptDays: number) => string;
  istidrak: (day: string) => string;
  welcomeBack: (gapDays: number) => string;
  surahComplete: (name: string) => string;
  khatma: (count: number) => string;
  medalEarned: (title: string) => string;
}

export interface BisharatOptions {
  /** Default true. */
  enabled?: boolean;
  /** Max bisharat per day, 1..3 (default 2). */
  perDay?: number;
  /** Bishara ids to switch off, e.g. ["halaqa"]. */
  disabled?: string[];
}

export interface MutanafisoonOptions {
  storage?: StorageAdapter;
  /** IANA zone used for "today"; default "UTC". */
  timeZone?: string;
  /** Reject invalid events (default true). When false, invalid events resolve to []. */
  strict?: boolean;
  /** ≥ 2, default 3. */
  maxGapDays?: number;
  /** Default 3. */
  istidrakWindowDays?: number;
  /** Default { amount: 1, unit: "ayat" } — any reading. */
  defaultWird?: Wird;
  points?: Partial<Record<PointReason, number>>;
  medals?: MedalDefinition[];
  includeDefaultMedals?: boolean;
  /** UI language of engine texts (bisharat stay Arabic). Default "ar". */
  locale?: Locale;
  labels?: Partial<Labels>;
  bisharat?: BisharatOptions;
  nightStartHour?: number;
  nightEndHour?: number;
  /** Optional maghrib/fajr provider; wins over the fixed night hours. */
  prayerTimes?: PrayerTimesFn;
  now?: () => Date;
  /** Called for non-fatal problems (e.g. ignored events when strict = false). */
  onWarning?: (message: string) => void;
}
