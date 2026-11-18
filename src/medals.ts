import type { MedalDefinition } from './types.js';

/** Default medals. All are monotonic counters: once earned, never removed. */
export const DEFAULT_MEDALS: readonly MedalDefinition[] = Object.freeze([
  {
    id: 'first-wird',
    title: 'البداية',
    description: 'أول يوم وفّيت فيه وردك',
    counter: 'kept',
    threshold: 1,
    en: { title: 'The Beginning', description: 'The first day you kept your wird' },
  },
  {
    id: 'kept-7',
    title: 'أسبوع مداومة',
    description: 'سبعة أيام وفّيت فيها وردك',
    counter: 'kept',
    threshold: 7,
    en: { title: 'A Week of Constancy', description: 'Seven days of keeping your wird' },
  },
  {
    id: 'kept-30',
    title: 'شهر مداومة',
    description: 'ثلاثون يومًا وفّيت فيها وردك',
    counter: 'kept',
    threshold: 30,
    en: { title: 'A Month of Constancy', description: 'Thirty days of keeping your wird' },
  },
  {
    id: 'kept-100',
    title: 'مئة يوم',
    description: 'مئة يوم وفّيت فيها وردك',
    counter: 'kept',
    threshold: 100,
    en: { title: 'One Hundred Days', description: 'One hundred days of keeping your wird' },
  },
  {
    id: 'opened-30',
    title: 'صاحب المصحف',
    description: 'فتحت المصحف في ثلاثين يومًا',
    counter: 'opened',
    threshold: 30,
    en: { title: 'Companion of the Mushaf', description: 'Opened the mushaf on thirty days' },
  },
  {
    id: 'istidrak-1',
    title: 'المستدرِك',
    description: 'استدركت يومًا فاتك',
    counter: 'istidrak',
    threshold: 1,
    en: { title: 'The Restorer', description: 'Made up a missed day' },
  },
  {
    id: 'baqarah',
    title: 'الزهراء الأولى',
    description: 'أتممت سورة البقرة',
    counter: 'surah:2',
    threshold: 1,
    en: { title: 'The First Radiant One', description: 'Completed Surat al-Baqarah' },
  },
  {
    id: 'kahf-4',
    title: 'أربع جمعات',
    description: 'أتممت الكهف في أربع جمعات',
    counter: 'kahf-friday',
    threshold: 4,
    en: { title: 'Four Fridays', description: 'Completed al-Kahf on four Fridays' },
  },
  {
    id: 'review-10',
    title: 'المتعاهِد',
    description: 'أتممت عشر مراجعات',
    counter: 'review',
    threshold: 10,
    en: { title: 'The Keeper', description: 'Completed ten reviews' },
  },
  {
    id: 'lesson-10',
    title: 'طالب القرآن',
    description: 'أتممت عشرة دروس',
    counter: 'lesson',
    threshold: 10,
    en: { title: 'Student of the Quran', description: 'Completed ten lessons' },
  },
  {
    id: 'khatma-1',
    title: 'أول ختمة',
    description: 'أتممت ختمة كاملة',
    counter: 'khatma',
    threshold: 1,
    en: { title: 'First Khatma', description: 'Completed the whole Quran' },
  },
] as MedalDefinition[]);

export function medalEarned(medal: MedalDefinition, counters: Record<string, number>): boolean {
  return (counters[medal.counter] ?? 0) >= medal.threshold;
}
