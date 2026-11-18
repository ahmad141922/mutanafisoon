import type { Labels, Locale } from './types.js';

/** Arabic count + "نقطة": 1 نقطة، 2 نقطتان، 3–10 نقاط، 11+ نقطة. */
export function formatPointsAr(n: number): string {
  if (n === 1) return '1 نقطة';
  if (n === 2) return 'نقطتان';
  const mod = n % 100;
  if (n >= 3 && n <= 10) return `${n} نقاط`;
  if (n > 100 && mod >= 3 && mod <= 10) return `${n} نقاط`;
  return `${n} نقطة`;
}

export function formatPointsEn(n: number): string {
  return n === 1 ? '1 point' : `${n} points`;
}

function dayAr(n: number): string {
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومان';
  if (n >= 3 && n <= 10) return `${n} أيام`;
  return `${n} يومًا`;
}

export const LABELS_AR: Labels = {
  points: {
    opened: 'فتح المصحف',
    wird: 'الوفاء بالورد',
    istidrak: 'استدراك يوم',
    review: 'مراجعة',
    lesson: 'درس',
    khatma: 'ختمة',
  },
  pointsWord: formatPointsAr,
  wirdKept: (k) => `وفّيت وردك اليوم. ${dayAr(k)} من المداومة.`,
  istidrak: (day) => `استدركت يوم ${day}. ما فات لا يضيع ما دمت تعود.`,
  welcomeBack: () => 'أهلًا بعودتك. المصحف في انتظارك، فابدأ بما تيسّر.',
  surahComplete: (name) => `أتممت سورة ${name}.`,
  khatma: (c) => (c === 1 ? 'أتممت ختمة كاملة. بارك الله لك.' : `أتممت الختمة رقم ${c}. بارك الله لك.`),
  medalEarned: (t) => `وسام جديد: ${t}`,
};

export const LABELS_EN: Labels = {
  points: {
    opened: 'Opened the mushaf',
    wird: 'Kept your wird',
    istidrak: 'Made up a day',
    review: 'Review',
    lesson: 'Lesson',
    khatma: 'Khatma',
  },
  pointsWord: formatPointsEn,
  wirdKept: (k) => `You kept your wird today. ${k === 1 ? '1 day' : `${k} days`} of constancy.`,
  istidrak: (day) => `You made up ${day}. Nothing is lost as long as you return.`,
  welcomeBack: () => 'Welcome back. Your mushaf is waiting; begin with whatever is easy.',
  surahComplete: (name) => `You completed Surat ${name}.`,
  khatma: (c) => (c === 1 ? 'You completed the whole Quran. May Allah bless it for you.' : `You completed khatma number ${c}. May Allah bless it for you.`),
  medalEarned: (t) => `New medal: ${t}`,
};

export function labelsFor(locale: Locale, overrides?: Partial<Labels>): Labels {
  const base = locale === 'en' ? LABELS_EN : LABELS_AR;
  return {
    ...base,
    ...overrides,
    points: { ...base.points, ...(overrides?.points ?? {}) },
  };
}

/** English transliterations of surah names, for locale "en". */
export const SURAH_NAMES_EN: readonly string[] = [
  'al-Fatihah', 'al-Baqarah', 'Al Imran', 'an-Nisa', 'al-Maidah', 'al-Anam', 'al-Araf', 'al-Anfal', 'at-Tawbah', 'Yunus',
  'Hud', 'Yusuf', 'ar-Rad', 'Ibrahim', 'al-Hijr', 'an-Nahl', 'al-Isra', 'al-Kahf', 'Maryam', 'Taha',
  'al-Anbiya', 'al-Hajj', 'al-Muminun', 'an-Nur', 'al-Furqan', 'ash-Shuara', 'an-Naml', 'al-Qasas', 'al-Ankabut', 'ar-Rum',
  'Luqman', 'as-Sajdah', 'al-Ahzab', 'Saba', 'Fatir', 'Ya-Sin', 'as-Saffat', 'Sad', 'az-Zumar', 'Ghafir',
  'Fussilat', 'ash-Shura', 'az-Zukhruf', 'ad-Dukhan', 'al-Jathiyah', 'al-Ahqaf', 'Muhammad', 'al-Fath', 'al-Hujurat', 'Qaf',
  'adh-Dhariyat', 'at-Tur', 'an-Najm', 'al-Qamar', 'ar-Rahman', 'al-Waqiah', 'al-Hadid', 'al-Mujadilah', 'al-Hashr', 'al-Mumtahanah',
  'as-Saff', 'al-Jumuah', 'al-Munafiqun', 'at-Taghabun', 'at-Talaq', 'at-Tahrim', 'al-Mulk', 'al-Qalam', 'al-Haqqah', 'al-Maarij',
  'Nuh', 'al-Jinn', 'al-Muzzammil', 'al-Muddaththir', 'al-Qiyamah', 'al-Insan', 'al-Mursalat', 'an-Naba', 'an-Naziat', 'Abasa',
  'at-Takwir', 'al-Infitar', 'al-Mutaffifin', 'al-Inshiqaq', 'al-Buruj', 'at-Tariq', 'al-Ala', 'al-Ghashiyah', 'al-Fajr', 'al-Balad',
  'ash-Shams', 'al-Layl', 'ad-Duha', 'ash-Sharh', 'at-Tin', 'al-Alaq', 'al-Qadr', 'al-Bayyinah', 'az-Zalzalah', 'al-Adiyat',
  'al-Qariah', 'at-Takathur', 'al-Asr', 'al-Humazah', 'al-Fil', 'Quraysh', 'al-Maun', 'al-Kawthar', 'al-Kafirun', 'an-Nasr',
  'al-Masad', 'al-Ikhlas', 'al-Falaq', 'an-Nas',
];
