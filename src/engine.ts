import { BISHARAT } from './bisharat-data.js';
import { CharterError, DEFAULT_POINTS, assertNoRewardTerm, checkCharter, learnerIdProblem } from './charter.js';
import { labelsFor, SURAH_NAMES_EN } from './labels.js';
import { DEFAULT_MEDALS, medalEarned } from './medals.js';
import { addKeptDay, isKept, summarizeMudawama } from './mudawama.js';
import {
  Coverage,
  MUSHAF_PAGES,
  RefError,
  SURAH_NAMES,
  completedSurahs,
  countAyat,
  covers,
  mergeSpans,
  parseRef,
  subtractSpan,
  surahSpan,
  toGlobal,
  type Span,
} from './quran.js';
import { MemoryStorage, emptyState } from './storage.js';
import {
  addDays,
  dayNumber,
  daysBetween,
  fridayKey,
  canonicalTimeZone,
  isValidTimeZone,
  localTime,
  nightKey,
  type NightWindow,
} from './time.js';
import type {
  Bishara,
  BisharaRecognition,
  BisharaTrigger,
  DayRecord,
  EarnedMedal,
  Labels,
  LearnerState,
  Locale,
  MedalDefinition,
  MutanafisoonEvent,
  MutanafisoonOptions,
  PointReason,
  Progress,
  Recognition,
  StorageAdapter,
  Wird,
  WirdUnit,
} from './types.js';

export class EventError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'EventError';
    this.code = code;
  }
}

const EVENT_TYPES = new Set([
  'mushaf.opened',
  'reading.completed',
  'wird.set',
  'review.completed',
  'lesson.completed',
  'practice.completed',
  'memorization.verified',
  'halaqa.attended',
]);
const WIRD_MAX: Record<WirdUnit, number> = { ayat: 6236, pages: MUSHAF_PAGES, minutes: 1440 };
const EVENT_ID = /^[\w.:-]{1,128}$/;
/** Hard cap on remembered event ids (they are also pruned by date). */
const SEEN_IDS_MAX = 5000;
const ZONE_SWITCH_MS = 24 * 3_600_000;
const SESSION_TTL_DAYS = 8;
/** Events older than this are rejected: their day has already been pruned. */
export const MAX_EVENT_AGE_DAYS = 7;
const FUTURE_TOLERANCE_MS = 10 * 60_000;

const KAHF_FIRST10: Span = [toGlobal(18, 1), toGlobal(18, 10)];
const KAHF_LAST10: Span = [toGlobal(18, 101), toGlobal(18, 110)];
const KHAWATIM: Span = [toGlobal(2, 285), toGlobal(2, 286)];
const KURSI = toGlobal(2, 255);

/** Surahs with their own bishara (so the generic "surah-complete" is not shown for them). */
const SPECIFIC_SURAHS = new Set([2, 3, 67, 112]);

interface Ctx {
  state: LearnerState;
  day: string;
  out: Recognition[];
  candidates: Map<BisharaTrigger, string | undefined>;
  suppressed: Set<BisharaTrigger>;
  tz: string;
}

interface ResolvedOptions {
  timeZone: string;
  strict: boolean;
  maxGapDays: number;
  istidrakWindowDays: number;
  defaultWird: Wird;
  points: Record<PointReason, number>;
  medals: MedalDefinition[];
  locale: Locale;
  labels: Labels;
  bisharatEnabled: boolean;
  perDay: number;
  disabled: Set<string>;
  night: NightWindow;
  now: () => Date;
  onWarning?: (m: string) => void;
}

export class Mutanafisoon {
  private readonly storage: StorageAdapter;
  private readonly o: ResolvedOptions;
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly bisharaByTrigger = new Map<BisharaTrigger, Bishara>();

  constructor(options: MutanafisoonOptions = {}) {
    const timeZone = canonicalTimeZone(options.timeZone ?? 'UTC');
    if (!timeZone) throw new RangeError(`Unknown time zone "${String(options.timeZone)}"`);
    const locale: Locale = options.locale === 'en' ? 'en' : 'ar';
    if (options.locale !== undefined && options.locale !== 'ar' && options.locale !== 'en') {
      throw new RangeError('locale must be "ar" or "en"');
    }
    const maxGapDays = options.maxGapDays ?? 3;
    const istidrakWindowDays = options.istidrakWindowDays ?? 3;
    const points = { ...DEFAULT_POINTS, ...(options.points ?? {}) } as Record<PointReason, number>;
    const custom = options.medals ?? [];
    const medals = [...(options.includeDefaultMedals === false ? [] : DEFAULT_MEDALS), ...custom];
    const ids = new Set<string>();
    for (const m of medals) {
      if (!m || typeof m.id !== 'string' || !m.id) throw new RangeError('Every medal needs an id');
      if (ids.has(m.id)) throw new RangeError(`Duplicate medal id "${m.id}"`);
      if (!Number.isFinite(m.threshold) || m.threshold < 1) {
        throw new RangeError(`Medal "${m.id}" threshold must be ≥ 1`);
      }
      ids.add(m.id);
    }
    const labels = labelsFor(locale, options.labels);
    checkCharter({
      maxGapDays,
      istidrakWindowDays,
      points: options.points,
      medals,
      texts: sampleLabelTexts(labels),
    });
    const defaultWird = options.defaultWird ?? { amount: 1, unit: 'ayat' };
    validateWird(defaultWird);
    const perDay = options.bisharat?.perDay ?? 2;
    if (!Number.isInteger(perDay) || perDay < 1 || perDay > 3) {
      throw new RangeError('bisharat.perDay must be 1, 2 or 3');
    }
    const nightStartHour = options.nightStartHour ?? 18;
    const nightEndHour = options.nightEndHour ?? 5;
    if (
      !Number.isFinite(nightStartHour) ||
      !Number.isFinite(nightEndHour) ||
      nightStartHour <= nightEndHour ||
      nightStartHour >= 24 ||
      nightEndHour < 0
    ) {
      throw new RangeError('nightStartHour must be after nightEndHour, both within 0..24');
    }
    this.o = {
      timeZone,
      strict: options.strict ?? true,
      maxGapDays,
      istidrakWindowDays,
      defaultWird: { amount: defaultWird.amount, unit: defaultWird.unit },
      points,
      medals,
      locale,
      labels,
      bisharatEnabled: options.bisharat?.enabled ?? true,
      perDay,
      disabled: new Set(options.bisharat?.disabled ?? []),
      night: { nightStartHour, nightEndHour, prayerTimes: options.prayerTimes, timeZone },
      now: options.now ?? (() => new Date()),
      onWarning: options.onWarning,
    };
    this.storage = options.storage ?? new MemoryStorage();
    for (const b of BISHARAT) this.bisharaByTrigger.set(b.trigger, b);
  }

  /** The engine's locale ("ar" | "en"). */
  get locale(): Locale {
    return this.o.locale;
  }

  /**
   * Record an event. Resolves with what to show the learner.
   * Rejects (EventError / RefError / CharterError) on invalid input when strict.
   * Events of the same learner are processed one at a time, in call order.
   */
  track(event: MutanafisoonEvent): Promise<Recognition[]> {
    const learnerId = (event as { learnerId?: unknown } | null)?.learnerId;
    const problem = learnerIdProblem(learnerId);
    if (problem) return Promise.reject(new EventError('invalid_learner_id', problem));
    return this.enqueue(learnerId as string, async () => {
      try {
        return await this.process(event);
      } catch (err) {
        if (!this.o.strict && (err instanceof EventError || err instanceof RefError)) {
          this.o.onWarning?.(`Ignored event: ${err.message}`);
          return [];
        }
        throw err;
      }
    });
  }

  /** Current progress for a learner (a fresh learner gets zeros). */
  async getProgress(learnerId: string): Promise<Progress> {
    const problem = learnerIdProblem(learnerId);
    if (problem) throw new EventError('invalid_learner_id', problem);
    return this.enqueue(learnerId, async () => {
      const now = this.o.now();
      const stored = await this.storage.get(learnerId);
      const zone = stored?.timeZone && isValidTimeZone(stored.timeZone) ? stored.timeZone : this.o.timeZone;
      const today = localTime(now, zone).day;
      const state = stored ? migrate(stored, today) : emptyState(today);
      return this.progressOf(learnerId, state, today);
    });
  }

  /** Right to erasure: delete everything stored for this learner. */
  async erase(learnerId: string): Promise<void> {
    const problem = learnerIdProblem(learnerId);
    if (problem) throw new EventError('invalid_learner_id', problem);
    await this.enqueue(learnerId, async () => {
      await this.storage.delete(learnerId);
    });
  }

  /** Export a learner's stored state (data portability). */
  async exportState(learnerId: string): Promise<LearnerState | null> {
    const problem = learnerIdProblem(learnerId);
    if (problem) throw new EventError('invalid_learner_id', problem);
    return this.enqueue(learnerId, async () => (await this.storage.get(learnerId)) ?? null);
  }

  /* -------------------------------------------------------------- internals */

  /**
   * The learner's zone is pinned in their state. A different engine zone (e.g. the learner
   * travelled) is adopted at most once per 24 h, so switching zones cannot mint extra days.
   */
  private zoneFor(state: LearnerState, now: Date): string {
    const wanted = this.o.timeZone;
    if (!state.timeZone) {
      state.timeZone = wanted;
      state.timeZoneSince = now.toISOString();
      return wanted;
    }
    if (state.timeZone === wanted) return wanted;
    const since = state.timeZoneSince ? Date.parse(state.timeZoneSince) : 0;
    if (!(now.getTime() - since < ZONE_SWITCH_MS) && isValidTimeZone(wanted)) {
      state.timeZone = wanted;
      state.timeZoneSince = now.toISOString();
      return wanted;
    }
    return isValidTimeZone(state.timeZone) ? state.timeZone : wanted;
  }

  /** Charter rule 1 at runtime: no generated text may mention reward (hadith quotes exempt). */
  private assertCharter(out: Recognition[]): void {
    for (const r of out) {
      if (r.type === 'bishara') continue;
      const texts = [r.message, (r as { label?: string }).label, (r as { title?: string }).title, (r as { description?: string }).description];
      for (const t of texts) if (t) assertNoRewardTerm(t, `${r.type} message`);
    }
  }

  private enqueue<T>(learnerId: string, job: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(learnerId) ?? Promise.resolve();
    const next = prev.then(job, job);
    const tail = next.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(learnerId, tail);
    void tail.then(() => {
      if (this.queues.get(learnerId) === tail) this.queues.delete(learnerId);
    });
    return next;
  }

  private async process(event: MutanafisoonEvent): Promise<Recognition[]> {
    if (!event || typeof event !== 'object') throw new EventError('invalid_event', 'Event must be an object');
    if (!EVENT_TYPES.has(event.type)) {
      throw new EventError('unknown_event_type', `Unknown event type "${String(event.type)}"`);
    }
    if (event.id !== undefined && (typeof event.id !== 'string' || !EVENT_ID.test(event.id))) {
      throw new EventError('invalid_event_id', 'id must match /^[\\w.:-]{1,128}$/');
    }
    const now = this.o.now();
    const at = resolveAt(event.at, now);
    const parsed = this.validate(event);

    const learnerId = event.learnerId;
    const stored = await this.storage.get(learnerId);
    const state = stored ? migrate(stored, localTime(now, this.o.timeZone).day) : emptyState(localTime(now, this.o.timeZone).day);
    const tz = this.zoneFor(state, now);
    const lt = localTime(at, tz);
    const today = localTime(now, tz).day;
    if (daysBetween(lt.day, today) > MAX_EVENT_AGE_DAYS) {
      throw new EventError('event_too_old', `Events older than ${MAX_EVENT_AGE_DAYS} days are not accepted`);
    }
    if (event.id && state.seenIds[event.id]) return [];

    const ctx: Ctx = { state, day: lt.day, out: [], candidates: new Map(), suppressed: new Set(), tz };

    // Welcome back after a long absence — never a reproach.
    if (state.lastActiveDay) {
      const gap = daysBetween(state.lastActiveDay, lt.day);
      if (gap > this.o.maxGapDays) {
        ctx.out.push({ type: 'welcome-back', gapDays: gap, message: this.o.labels.welcomeBack(gap) });
      }
    }

    const medalsBefore = new Set(Object.keys(state.medals));
    const day = this.dayRecord(state, lt.day);

    switch (event.type) {
      case 'mushaf.opened':
        this.markOpened(ctx, day);
        break;
      case 'reading.completed':
        this.reading(ctx, day, parsed.spans, event.pages, event.minutes, event.mode, lt);
        break;
      case 'review.completed':
        this.reading(ctx, day, parsed.spans, event.pages, event.minutes, undefined, lt);
        this.bump(state, 'review');
        this.award(ctx, 'review');
        ctx.candidates.set('review', undefined);
        break;
      case 'wird.set': {
        const setAtTs = at.toISOString();
        // A late-arriving older wird.set must not replace a newer choice (nor move setAt back).
        if (state.wird?.setAtTs && setAtTs < state.wird.setAtTs) break;
        state.wird = { amount: event.wird.amount, unit: event.wird.unit, setAt: lt.day, setAtTs };
        // Re-evaluate today against the new wird.
        this.checkWird(ctx, day);
        break;
      }
      case 'lesson.completed':
        this.bump(state, 'lesson');
        this.award(ctx, 'lesson');
        ctx.candidates.set('lesson', undefined);
        break;
      case 'practice.completed':
        if (event.struggled === true || (event.corrections ?? 0) >= 3) {
          ctx.candidates.set('struggle', undefined);
        }
        this.bump(state, 'practice');
        break;
      case 'memorization.verified': {
        const spans = parsed.spans as Span[];
        this.bump(state, 'memorization');
        if (covers(spans, KAHF_FIRST10) || covers(spans, KAHF_LAST10)) {
          ctx.candidates.set('kahf-memorized', undefined);
        }
        break;
      }
      case 'halaqa.attended':
        this.bump(state, 'halaqa');
        ctx.candidates.set('halaqa', undefined);
        break;
    }

    this.emitBisharat(ctx);
    this.emitMedals(ctx, medalsBefore);

    this.assertCharter(ctx.out);
    if (!state.lastActiveDay || state.lastActiveDay < lt.day) state.lastActiveDay = lt.day;
    if (event.id) state.seenIds[event.id] = today;
    this.prune(state, today);
    await this.storage.set(learnerId, state);
    return ctx.out;
  }

  private validate(event: MutanafisoonEvent): { spans?: Span[] } {
    const e = event as unknown as Record<string, unknown>;
    const optionalNumber = (key: string, max: number) => {
      const v = e[key];
      if (v === undefined) return;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) {
        throw new EventError('invalid_field', `${key} must be a number between 0 and ${max}`);
      }
    };
    let spans: Span[] | undefined;
    if (e.ref !== undefined) {
      if (typeof e.ref !== 'string') throw new EventError('invalid_field', 'ref must be a string');
      spans = parseRef(e.ref);
    }
    switch (event.type) {
      case 'reading.completed':
      case 'review.completed':
        optionalNumber('pages', MUSHAF_PAGES);
        optionalNumber('minutes', 1440);
        if (event.type === 'reading.completed' && e.mode !== undefined && e.mode !== 'bedtime' && e.mode !== 'qiyam') {
          throw new EventError('invalid_field', 'mode must be "bedtime" or "qiyam"');
        }
        break;
      case 'wird.set':
        validateWird(e.wird);
        break;
      case 'practice.completed':
        if (e.struggled !== undefined && typeof e.struggled !== 'boolean') {
          throw new EventError('invalid_field', 'struggled must be a boolean');
        }
        optionalNumber('corrections', 10_000);
        break;
      case 'memorization.verified':
        if (!spans) throw new EventError('invalid_field', 'memorization.verified requires ref');
        break;
      case 'halaqa.attended':
        if (e.groupId !== undefined && (typeof e.groupId !== 'string' || !EVENT_ID.test(e.groupId))) {
          throw new EventError('invalid_field', 'groupId must match /^[\\w.:-]{1,128}$/');
        }
        break;
    }
    return { spans };
  }

  private dayRecord(state: LearnerState, day: string): DayRecord {
    let d = state.days[day];
    if (!d) {
      d = { opened: false, ayat: 0, pages: 0, minutes: 0, read: false, istidrakUsed: 0 };
      state.days[day] = d;
    }
    return d;
  }

  private bump(state: LearnerState, counter: string, by = 1): number {
    state.counters[counter] = (state.counters[counter] ?? 0) + by;
    return state.counters[counter];
  }

  /** Grant points once per reason per day (or per key for istidrak). */
  private award(ctx: Ctx, reason: PointReason, key = `${reason}:${ctx.day}`): void {
    if (ctx.state.awarded[key]) return;
    ctx.state.awarded[key] = true;
    const pts = this.o.points[reason];
    if (!pts) return;
    ctx.state.points += pts;
    const L = this.o.labels;
    ctx.out.push({
      type: 'points',
      reason,
      points: pts,
      total: ctx.state.points,
      label: L.points[reason],
      message: `+${L.pointsWord(pts)} — ${L.points[reason]}`,
    });
  }

  private markOpened(ctx: Ctx, day: DayRecord): void {
    if (!day.opened) {
      day.opened = true;
      this.bump(ctx.state, 'opened');
    }
    this.award(ctx, 'opened');
  }

  private reading(
    ctx: Ctx,
    day: DayRecord,
    spans: Span[] | undefined,
    pages: number | undefined,
    minutes: number | undefined,
    mode: 'bedtime' | 'qiyam' | undefined,
    lt: ReturnType<typeof localTime>,
  ): void {
    const { state } = ctx;
    this.markOpened(ctx, day);
    const firstRead = !day.read;
    day.read = true;
    const ayat = spans ? countAyat(spans) : 0;
    day.ayat += ayat;
    day.pages = Math.min(day.pages + (pages ?? 0), MUSHAF_PAGES * 10);
    day.minutes = Math.min(day.minutes + (minutes ?? 0), 1440);
    if (firstRead) ctx.candidates.set('daily-reading', undefined);

    if (spans && spans.length) {
      this.khatma(ctx, spans);
      this.sessions(ctx, spans, mode, lt);
    }
    this.checkWird(ctx, day);
  }

  private khatma(ctx: Ctx, spans: Span[]): void {
    const cov = new Coverage(ctx.state.coverage);
    cov.add(spans);
    if (cov.isComplete) {
      const n = this.bump(ctx.state, 'khatma');
      cov.clear();
      ctx.out.push({ type: 'khatma', count: n, message: this.o.labels.khatma(n) });
      this.award(ctx, 'khatma');
    }
    ctx.state.coverage = cov.toString();
  }

  private session(state: LearnerState, key: string, spans: Span[], touched: string) {
    const s = state.sessions[key] ?? { spans: [], ayat: 0, touched };
    s.spans = mergeSpans([...s.spans, ...spans]);
    s.ayat += countAyat(spans);
    s.touched = touched;
    state.sessions[key] = s;
    return s;
  }

  private sessions(
    ctx: Ctx,
    spans: Span[],
    mode: 'bedtime' | 'qiyam' | undefined,
    lt: ReturnType<typeof localTime>,
  ): void {
    const { state } = ctx;
    // Surah completion across sessions.
    const any = this.session(state, 'surah:any', spans, ctx.day);
    const done = completedSurahs(any.spans).filter((s) => spans.some(([a, b]) => {
      const [sa, sb] = surahSpan(s);
      return a <= sb && b >= sa;
    }));
    for (const s of done) {
      any.spans = subtractSpan(any.spans, surahSpan(s));
    }
    any.ayat = countAyat(any.spans);

    const window = { ...this.o.night, timeZone: ctx.tz };
    const night = nightKey(lt, window);
    const friday = fridayKey(lt, window);
    let bed: { spans: Span[] } | undefined;
    if (night) {
      const ns = this.session(state, `night:${night}`, spans, ctx.day);
      if (covers(ns.spans, KHAWATIM)) ctx.candidates.set('khawatim-night', undefined);
    }
    if (mode === 'bedtime') {
      // Bedtime is opted into by the learner; keyed by the night (or the day, if read before maghrib).
      bed = this.session(state, `bed:${night ?? ctx.day}`, spans, ctx.day);
      if (spans.some(([a, b]) => a <= KURSI && b >= KURSI)) ctx.candidates.set('kursi-bedtime', undefined);
      if (covers(bed.spans, surahSpan(32)) && covers(bed.spans, surahSpan(67))) {
        const touches = spans.some(([a, b]) => {
          const [s32a, s32b] = surahSpan(32);
          const [s67a, s67b] = surahSpan(67);
          return (a <= s32b && b >= s32a) || (a <= s67b && b >= s67a);
        });
        if (touches) {
          ctx.candidates.set('sajda-mulk-bedtime', undefined);
          ctx.suppressed.add('mulk');
        }
      }
    }
    if (mode === 'qiyam' && night) {
      const q = this.session(state, `qiyam:${night}`, spans, ctx.day);
      if (q.ayat >= 10) ctx.candidates.set('qiyam', undefined);
    }
    let kahfFriday = false;
    if (friday) {
      const f = this.session(state, `friday:${friday}`, spans, ctx.day);
      const counted = `kahf-friday:${friday}`;
      if (covers(f.spans, surahSpan(18)) && !state.awarded[counted]) {
        state.awarded[counted] = true;
        this.bump(state, 'kahf-friday');
        ctx.candidates.set('kahf-friday', undefined);
        kahfFriday = true;
      }
    }

    for (const s of done) {
      const n = this.bump(state, `surah:${s}`);
      const name = this.o.locale === 'en' ? SURAH_NAMES_EN[s - 1] : SURAH_NAMES[s - 1];
      ctx.out.push({ type: 'surah-complete', surah: s, name, message: this.o.labels.surahComplete(name) });
      if (s === 2) {
        ctx.candidates.set(n % 2 === 1 ? 'zahrawain' : 'baqarah-house', SURAH_NAMES[1]);
      } else if (s === 3) {
        ctx.candidates.set('zahrawain', SURAH_NAMES[2]);
      } else if (s === 67) {
        ctx.candidates.set('mulk', undefined);
      } else if (s === 112) {
        ctx.candidates.set('ikhlas', undefined);
      } else if (!(s === 18 && kahfFriday) && !SPECIFIC_SURAHS.has(s)) {
        ctx.candidates.set('surah-complete', undefined);
      }
    }
  }

  private effectiveWird(state: LearnerState): { wird: Wird; own: boolean } {
    if (state.wird) return { wird: { amount: state.wird.amount, unit: state.wird.unit }, own: true };
    return { wird: this.o.defaultWird, own: false };
  }

  private amountFor(day: DayRecord, unit: WirdUnit): number {
    return unit === 'ayat' ? day.ayat : unit === 'pages' ? day.pages : day.minutes;
  }

  private wirdDone(state: LearnerState, day: DayRecord): boolean {
    const { wird, own } = this.effectiveWird(state);
    if (!own) {
      // Default wird: any reading counts (unless the app configured a bigger default).
      if (wird.unit === 'ayat' && wird.amount <= 1) return day.read;
    }
    return this.amountFor(day, wird.unit) >= wird.amount;
  }

  private checkWird(ctx: Ctx, day: DayRecord): void {
    const { state } = ctx;
    if (!this.wirdDone(state, day)) return;
    const dn = dayNumber(ctx.day);
    if (addKeptDay(state.kept, dn)) {
      const kept = this.bump(state, 'kept');
      ctx.out.push({ type: 'wird-kept', day: ctx.day, keptDays: kept, message: this.o.labels.wirdKept(kept) });
      this.award(ctx, 'wird');
      if (kept % 7 === 0) ctx.candidates.set('wird-kept-week', undefined);
    }
    this.istidrak(ctx, day);
  }

  /** Days that a surplus on `day` could make up, most recent first. */
  private missedDays(state: LearnerState, day: string): string[] {
    if (!state.wird) return [];
    const out: string[] = [];
    for (let i = 1; i <= this.o.istidrakWindowDays; i++) {
      const d = addDays(day, -i);
      if (d <= state.wird.setAt) break;
      if (!isKept(state.kept, dayNumber(d))) out.push(d);
    }
    return out;
  }

  private istidrak(ctx: Ctx, day: DayRecord): void {
    const { state } = ctx;
    if (!state.wird) return; // only for a wird the learner chose
    const amount = this.amountFor(day, state.wird.unit);
    const allowed = Math.floor(amount / state.wird.amount) - 1;
    while (day.istidrakUsed < allowed) {
      const target = this.missedDays(state, ctx.day)[0];
      if (!target) return;
      day.istidrakUsed++;
      addKeptDay(state.kept, dayNumber(target));
      const kept = this.bump(state, 'kept');
      this.bump(state, 'istidrak');
      ctx.out.push({ type: 'istidrak', day: target, message: this.o.labels.istidrak(target) });
      this.award(ctx, 'istidrak', `istidrak:${target}`);
      if (kept % 7 === 0) ctx.candidates.set('wird-kept-week', undefined);
    }
  }

  private emitBisharat(ctx: Ctx): void {
    if (!this.o.bisharatEnabled) return;
    const { state } = ctx;
    if (state.bisharat.day !== ctx.day) {
      // Out-of-order past events must not reset today's quota.
      if (state.bisharat.day && state.bisharat.day > ctx.day) return;
      state.bisharat.day = ctx.day;
      state.bisharat.shown = 0;
    }
    const list: { b: Bishara; surah?: string }[] = [];
    for (const [trigger, surah] of ctx.candidates) {
      if (ctx.suppressed.has(trigger)) continue;
      const b = this.bisharaByTrigger.get(trigger);
      if (!b || this.o.disabled.has(b.id)) continue;
      list.push({ b, surah });
    }
    list.sort((x, y) => x.b.priority - y.b.priority);
    for (const { b, surah } of list) {
      if (state.bisharat.shown >= this.o.perDay) break;
      const last = state.bisharat.last[b.id];
      if (last && daysBetween(last, ctx.day) < b.cooldownDays) continue;
      state.bisharat.last[b.id] = ctx.day;
      state.bisharat.shown++;
      const rec: BisharaRecognition = {
        type: 'bishara',
        id: b.id,
        message: surah ? b.message.split('{surah}').join(surah) : b.message,
        hadith: b.hadith,
        takhrij: b.takhrij,
        sourceUrl: b.sourceUrl,
      };
      ctx.out.push(rec);
    }
  }

  private emitMedals(ctx: Ctx, before: Set<string>): void {
    for (const m of this.o.medals) {
      if (before.has(m.id) || ctx.state.medals[m.id]) continue;
      if (medalEarned(m, ctx.state.counters)) {
        ctx.state.medals[m.id] = ctx.day;
        const t = this.medalText(m);
        ctx.out.push({ type: 'medal', id: m.id, title: t.title, description: t.description, message: this.o.labels.medalEarned(t.title) });
      }
    }
  }

  private medalText(m: MedalDefinition): { title: string; description: string } {
    if (this.o.locale === 'en' && m.en) return m.en;
    return { title: m.title, description: m.description };
  }

  private prune(state: LearnerState, today: string): void {
    const keepDays = Math.max(MAX_EVENT_AGE_DAYS, this.o.istidrakWindowDays) + 2;
    const horizon = addDays(today, -keepDays);
    for (const d of Object.keys(state.days)) if (d < horizon) delete state.days[d];
    for (const k of Object.keys(state.awarded)) {
      const d = k.slice(k.lastIndexOf(':') + 1);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < horizon) delete state.awarded[k];
    }
    const sessionHorizon = addDays(today, -SESSION_TTL_DAYS);
    for (const [k, s] of Object.entries(state.sessions)) {
      if (k !== 'surah:any' && s.touched < sessionHorizon) delete state.sessions[k];
    }
    for (const [id, d] of Object.entries(state.bisharat.last)) {
      if (daysBetween(d, today) > 60) delete state.bisharat.last[id];
    }
    // Event ids are remembered for as long as an event may arrive late (by date, not by count).
    const ids = Object.entries(state.seenIds);
    for (const [id, d] of ids) if (d < horizon) delete state.seenIds[id];
    const left = Object.entries(state.seenIds);
    if (left.length > SEEN_IDS_MAX) {
      left.sort((x, y) => (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));
      for (const [id] of left.slice(0, left.length - SEEN_IDS_MAX)) delete state.seenIds[id];
    }
  }

  private progressOf(learnerId: string, state: LearnerState, today: string): Progress {
    const day = state.days[today] ?? { opened: false, ayat: 0, pages: 0, minutes: 0, read: false, istidrakUsed: 0 };
    const { wird, own } = this.effectiveWird(state);
    const done = this.wirdDone(state, day) || isKept(state.kept, dayNumber(today));
    let progress: number;
    if (!own && wird.unit === 'ayat' && wird.amount <= 1) progress = day.read ? 1 : 0;
    else progress = Math.min(1, this.amountFor(day, wird.unit) / wird.amount);
    if (done) progress = 1;
    const medals: EarnedMedal[] = [];
    for (const m of this.o.medals) {
      const at = state.medals[m.id];
      if (at) medals.push({ id: m.id, ...this.medalText(m), earnedAt: at });
    }
    const cov = new Coverage(state.coverage);
    return {
      learnerId,
      points: state.points,
      pointsLabel: this.o.labels.pointsWord(state.points),
      wird: { ...wird, setAt: state.wird?.setAt ?? null, isDefault: !own },
      today: {
        day: today,
        opened: day.opened,
        ayat: day.ayat,
        pages: day.pages,
        minutes: day.minutes,
        wirdDone: done,
        wirdProgress: Math.round(progress * 1000) / 1000,
      },
      mudawama: summarizeMudawama(state.kept, today, this.o.maxGapDays),
      canMakeUp: this.missedDays(state, today),
      medals,
      khatma: { completed: state.counters.khatma ?? 0, currentPercent: cov.percent },
    };
  }
}

function validateWird(w: unknown): asserts w is Wird {
  const wird = w as Wird | undefined;
  if (!wird || typeof wird !== 'object') throw new EventError('invalid_wird', 'wird must be { amount, unit }');
  if (wird.unit !== 'ayat' && wird.unit !== 'pages' && wird.unit !== 'minutes') {
    throw new EventError('invalid_wird', 'wird.unit must be "ayat", "pages" or "minutes"');
  }
  if (!Number.isInteger(wird.amount) || wird.amount < 1 || wird.amount > WIRD_MAX[wird.unit]) {
    throw new EventError('invalid_wird', `wird.amount must be a whole number from 1 to ${WIRD_MAX[wird.unit]} ${wird.unit}`);
  }
}

/** Every text a label set can produce, sampled, for the charter check at construction. */
function sampleLabelTexts(L: Labels): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(L.points)) out[`labels.points.${k}`] = v;
  for (const n of [0, 1, 2, 3, 7, 10, 11, 50, 100, 103]) out[`labels.pointsWord(${n})`] = L.pointsWord(n);
  for (const n of [1, 2, 7, 30]) out[`labels.wirdKept(${n})`] = L.wirdKept(n);
  out['labels.istidrak'] = L.istidrak('2026-01-01');
  out['labels.welcomeBack'] = L.welcomeBack(10);
  out['labels.surahComplete'] = L.surahComplete('x');
  for (const n of [1, 2]) out[`labels.khatma(${n})`] = L.khatma(n);
  out['labels.medalEarned'] = L.medalEarned('x');
  for (const [k, v] of Object.entries(out)) if (typeof v !== 'string') throw new TypeError(` must return a string`);
  return out;
}

function resolveAt(at: unknown, now: Date): Date {
  if (at === undefined) return now;
  let d: Date;
  if (at instanceof Date) d = at;
  else if (typeof at === 'string' && at.length <= 40 && /^\d{4}-\d{2}-\d{2}T/.test(at)) d = new Date(at);
  else throw new EventError('invalid_at', 'at must be an ISO 8601 timestamp');
  if (Number.isNaN(d.getTime())) throw new EventError('invalid_at', 'at must be an ISO 8601 timestamp');
  if (d.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    throw new EventError('event_in_future', 'at is in the future');
  }
  return d;
}

function migrate(s: LearnerState, today: string): LearnerState {
  // Defensive defaults for states written by older versions.
  if (Array.isArray(s.seenIds)) {
    s.seenIds = Object.fromEntries((s.seenIds as unknown as string[]).map((id) => [id, today]));
  }
  s.days ??= {};
  s.kept ??= [];
  s.counters ??= {};
  s.awarded ??= {};
  s.medals ??= {};
  s.bisharat ??= { last: {}, shown: 0 };
  s.sessions ??= {};
  s.coverage ??= new Coverage().toString();
  s.seenIds ??= {};
  s.points ??= 0;
  return s;
}

export function createMutanafisoon(options?: MutanafisoonOptions): Mutanafisoon {
  return new Mutanafisoon(options);
}

export { CharterError };
