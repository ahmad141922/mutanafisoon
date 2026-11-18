import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  BISHARAT,
  CharterError,
  DEFAULT_MEDALS,
  LABELS_AR,
  LABELS_EN,
  checkCharter,
  createMutanafisoon,
  findRewardTerm,
  learnerIdProblem,
} from '../src/index';

describe('charter: no number is attributed to reward', () => {
  it.each([
    'لك 10 حسنات',
    'حسنةً',
    'الحسنات',
    'والحسنة',
    'فالأجر عظيم',
    'بالأجر',
    'أجرُك',
    'أجرًا',
    'أجور',
    'ثوابك',
    'كالثواب',
    'لِلأَجْرِ',
    'حسنتان',
    'You earned 100 hasanat',
    'Hasanah x10',
    'your ajr',
    'thawab points',
    'sawab',
  ])('rejects %s', (text) => {
    expect(findRewardTerm(text)).not.toBeNull();
  });

  it.each(['إجراء', 'حسن الخلق', 'أسبوع مداومة', 'فتح المصحف', 'reward', 'Kept your wird', 'ثوابت'])(
    'accepts %s',
    (text) => {
      expect(findRewardTerm(text)).toBeNull();
    },
  );

  it('rejects reward terms in labels and medals', () => {
    expect(() => createMutanafisoon({ labels: { points: { wird: 'أجر الورد' } as never } })).toThrow(CharterError);
    expect(() =>
      createMutanafisoon({ medals: [{ id: 'x', title: '1000 حسنة', description: 'd', counter: 'kept', threshold: 1 }] }),
    ).toThrow(CharterError);
  });

  it('enforces maxGapDays ≥ 2 and non-negative points', () => {
    expect(() => createMutanafisoon({ maxGapDays: 1 })).toThrow(CharterError);
    expect(() => createMutanafisoon({ points: { wird: -1 } })).toThrow(CharterError);
    expect(() => checkCharter({ maxGapDays: 2, points: { opened: 0 } })).not.toThrow();
  });

  it('built-in texts respect the charter in both locales', () => {
    for (const m of DEFAULT_MEDALS) {
      expect(findRewardTerm(m.title)).toBeNull();
      expect(findRewardTerm(m.description)).toBeNull();
      expect(findRewardTerm(m.en!.title)).toBeNull();
    }
    for (const L of [LABELS_AR, LABELS_EN]) {
      const texts = [
        ...Object.values(L.points),
        L.wirdKept(7),
        L.istidrak('2026-01-01'),
        L.welcomeBack(9),
        L.surahComplete('x'),
        L.khatma(2),
        L.medalEarned('x'),
        L.pointsWord(5),
      ];
      for (const t of texts) expect(findRewardTerm(t), t).toBeNull();
    }
  });

  it('exposes no leaderboard or comparison API', () => {
    const engine = createMutanafisoon() as unknown as Record<string, unknown>;
    for (const name of ['leaderboard', 'ranking', 'rank', 'compare', 'topLearners', 'listLearners']) {
      expect(engine[name]).toBeUndefined();
    }
  });
});

describe('privacy', () => {
  it('accepts pseudonymous ids and rejects emails / phone numbers', () => {
    expect(learnerIdProblem('u_7f3a')).toBeNull();
    expect(learnerIdProblem('app:42')).toBeNull();
    expect(learnerIdProblem('a@b.com')).not.toBeNull();
    expect(learnerIdProblem('01012345678')).not.toBeNull();
    expect(learnerIdProblem('+201012345678')).not.toBeNull();
    expect(learnerIdProblem('966-55-123-4567')).not.toBeNull();
    expect(learnerIdProblem('x'.repeat(129))).not.toBeNull();
    expect(learnerIdProblem('أحمد')).not.toBeNull();
  });
});

describe('bisharat data', () => {
  it('has the 17 accepted bisharat with unique ids and triggers', () => {
    expect(BISHARAT).toHaveLength(17);
    expect(new Set(BISHARAT.map((b) => b.id)).size).toBe(17);
    expect(new Set(BISHARAT.map((b) => b.trigger)).size).toBe(17);
    for (const b of BISHARAT) {
      expect(b.status).toBe('accepted');
      expect(b.sourceUrl).toMatch(/^https:\/\//);
    }
  });

  it('hadith texts, takhrij and links are unchanged (tamper guard)', () => {
    const digest = createHash('sha256')
      .update(JSON.stringify(BISHARAT.map((b) => [b.id, b.row, b.trigger, b.priority, b.cooldownDays, b.message, b.hadith, b.takhrij, b.sourceUrl])))
      .digest('hex');
    // If this fails, someone edited the bisharat. Get Ahmad's review, then update the digest.
    expect(digest).toBe('869bb7c736ddcfdfb2fbeb5fba03e59e841bb2ae81d3e6509057030ee7c7c5f1');
  });
});
