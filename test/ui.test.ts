// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createMutanafisoon } from '../src/index';
import { CARD_TAG, MutanafisoonCard, defineMutanafisoonCard, escapeHtml } from '../src/ui';

describe('<mutanafisoon-card>', () => {
  it('registers once and renders progress in Shadow DOM (RTL by default)', async () => {
    expect(defineMutanafisoonCard()).toBe(true);
    expect(defineMutanafisoonCard()).toBe(true);
    expect(customElements.get(CARD_TAG)).toBe(MutanafisoonCard);

    const el = document.createElement(CARD_TAG) as MutanafisoonCard;
    document.body.appendChild(el);
    expect(el.getAttribute('dir')).toBe('rtl');
    expect(el.shadowRoot!.textContent).toContain('لا بيانات بعد');

    const engine = createMutanafisoon({ now: () => new Date('2026-11-02T10:00:00Z') });
    const recs = await engine.track({ learnerId: 'u_1', type: 'reading.completed', ref: '2:1-5' });
    el.progress = await engine.getProgress('u_1');
    el.recognitions = recs;
    const text = el.shadowRoot!.textContent!;
    expect(text).toContain('وُفّي');
    expect(text).toContain('11 نقطة');
    expect(text).toContain('البداية');
    expect(el.shadowRoot!.querySelectorAll('.medals li').length).toBe(1);
    expect(el.shadowRoot!.querySelector('[aria-live]')).not.toBeNull();
  });

  it('switches to English and LTR', async () => {
    defineMutanafisoonCard();
    const el = document.createElement(CARD_TAG) as MutanafisoonCard;
    el.setAttribute('lang', 'en');
    document.body.appendChild(el);
    expect(el.getAttribute('dir')).toBe('ltr');
    const engine = createMutanafisoon({ locale: 'en', now: () => new Date('2026-11-02T10:00:00Z') });
    await engine.track({ learnerId: 'u_1', type: 'wird.set', wird: { amount: 10, unit: 'ayat' } });
    await engine.track({ learnerId: 'u_1', type: 'reading.completed', ref: '2:1-5' });
    el.progress = await engine.getProgress('u_1');
    const text = el.shadowRoot!.textContent!;
    expect(text).toContain('50%');
    expect(text).toContain('No medals yet');
    expect(text).toContain('1 point');
  });

  it('escapes untrusted text', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>"\'&')).toBe('&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;');
    defineMutanafisoonCard();
    const el = document.createElement(CARD_TAG) as MutanafisoonCard;
    document.body.appendChild(el);
    el.progress = {
      learnerId: 'x',
      points: 0,
      pointsLabel: '',
      wird: { amount: 1, unit: 'ayat', setAt: null, isDefault: true },
      today: { day: '2026-01-01', opened: false, ayat: 0, pages: 0, minutes: 0, wirdDone: false, wirdProgress: 0 },
      mudawama: { keptDays: 0, currentRun: 0, longestRun: 0, lastKeptDay: null, active: false },
      canMakeUp: [],
      medals: [{ id: 'm', title: '<script>x</script>', description: 'd', earnedAt: '2026-01-01' }],
      khatma: { completed: 0, currentPercent: 0 },
    };
    expect(el.shadowRoot!.querySelector('script')).toBeNull();
  });
});
