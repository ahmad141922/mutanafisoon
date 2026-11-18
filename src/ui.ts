/**
 * <mutanafisoon-card> — a small progress card (Shadow DOM, RTL by default).
 * Theme with CSS variables: --mtn-bg, --mtn-ink, --mtn-muted, --mtn-accent, --mtn-gold,
 * --mtn-track, --mtn-radius, --mtn-font.
 *
 *   import { defineMutanafisoonCard } from '@tajweedoo/mutanafisoon/ui';
 *   defineMutanafisoonCard();
 *   card.progress = await engine.getProgress(id);
 */
import type { Progress, Recognition } from './types.js';
import { formatPointsAr, formatPointsEn } from './labels.js';

export const CARD_TAG = 'mutanafisoon-card';

const TEXT = {
  ar: {
    wird: 'الورد اليوم',
    done: 'وُفّي',
    points: 'النقاط',
    run: 'المداومة',
    kept: 'أيام محفوظة',
    medals: 'الأوسمة',
    noMedals: 'لا أوسمة بعد',
    khatma: 'الختمة',
    empty: 'لا بيانات بعد',
    units: { ayat: 'آية', pages: 'صفحة', minutes: 'دقيقة' },
    days: (n: number) => (n === 1 ? 'يوم' : n === 2 ? 'يومان' : n <= 10 ? `${n} أيام` : `${n} يومًا`),
    points_: formatPointsAr,
  },
  en: {
    wird: "Today's wird",
    done: 'Kept',
    points: 'Points',
    run: 'Constancy',
    kept: 'kept days',
    medals: 'Medals',
    noMedals: 'No medals yet',
    khatma: 'Khatma',
    empty: 'No data yet',
    units: { ayat: 'ayat', pages: 'pages', minutes: 'minutes' },
    days: (n: number) => (n === 1 ? '1 day' : `${n} days`),
    points_: formatPointsEn,
  },
};

export function escapeHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );
}

const STYLE = `
:host{display:block;font-family:var(--mtn-font,inherit);color:var(--mtn-ink,#15211e);
  background:var(--mtn-bg,#fff);border-radius:var(--mtn-radius,14px);
  border:1px solid var(--mtn-line,rgba(21,33,30,.12));padding:16px;box-sizing:border-box}
.top{display:flex;gap:16px;align-items:center}
.ring{position:relative;width:88px;height:88px;flex:none}
.ring svg{width:100%;height:100%;transform:rotate(-90deg)}
.ring .track{stroke:var(--mtn-track,rgba(21,33,30,.1))}
.ring .bar{stroke:var(--mtn-accent,#24418f);transition:stroke-dashoffset .5s ease}
.ring .label{position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-size:13px;line-height:1.3}
.ring .pct{font-size:20px;font-weight:700;display:block}
.stats{display:grid;gap:6px;font-size:14px}
.stats b{font-size:18px}
.muted{color:var(--mtn-muted,#5b6763)}
.medals{margin-top:14px;display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0}
.medals li{border:1px solid var(--mtn-gold,#9a7120);color:var(--mtn-gold,#9a7120);border-radius:999px;padding:2px 10px;font-size:12px}
h3{margin:14px 0 4px;font-size:13px;font-weight:600}
.rec{margin:10px 0 0;padding:0;list-style:none;font-size:13px;display:grid;gap:4px}
@media (prefers-reduced-motion: reduce){.ring .bar{transition:none}}
`;

type Lang = keyof typeof TEXT;

function baseClass(): typeof HTMLElement {
  return (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) as typeof HTMLElement;
}

export class MutanafisoonCard extends baseClass() {
  static get observedAttributes(): string[] {
    return ['lang'];
  }
  private _progress: Progress | null = null;
  private _recognitions: Recognition[] = [];
  private root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
  }

  connectedCallback(): void {
    if (!this.hasAttribute('dir')) this.setAttribute('dir', this.lang_ === 'en' ? 'ltr' : 'rtl');
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) {
      this.setAttribute('dir', this.lang_ === 'en' ? 'ltr' : 'rtl');
      this.render();
    }
  }

  get lang_(): Lang {
    return this.getAttribute('lang') === 'en' ? 'en' : 'ar';
  }

  get progress(): Progress | null {
    return this._progress;
  }
  set progress(p: Progress | null) {
    this._progress = p;
    this.render();
  }

  /** Optional: recognitions to list under the card (messages only). */
  get recognitions(): Recognition[] {
    return this._recognitions;
  }
  set recognitions(r: Recognition[]) {
    this._recognitions = Array.isArray(r) ? r.slice(0, 5) : [];
    this.render();
  }

  render(): void {
    const t = TEXT[this.lang_];
    const p = this._progress;
    if (!p) {
      this.root.innerHTML = `<style>${STYLE}</style><p class="muted">${t.empty}</p>`;
      return;
    }
    const pct = Math.round(Math.max(0, Math.min(1, p.today.wirdProgress)) * 100);
    const C = 2 * Math.PI * 40;
    const offset = C * (1 - pct / 100);
    const unit = t.units[p.wird.unit];
    const medals = p.medals.length
      ? `<ul class="medals" part="medals">${p.medals.map((m) => `<li title="${escapeHtml(m.description)}">${escapeHtml(m.title)}</li>`).join('')}</ul>`
      : `<p class="muted" style="margin:14px 0 0;font-size:13px">${t.noMedals}</p>`;
    const recs = this._recognitions.length
      ? `<ul class="rec" aria-live="polite">${this._recognitions.map((r) => `<li>${escapeHtml(r.message)}</li>`).join('')}</ul>`
      : '';
    this.root.innerHTML = `<style>${STYLE}</style>
<div class="top" part="top">
  <div class="ring" role="img" aria-label="${escapeHtml(t.wird)}: ${pct}%">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle class="track" cx="50" cy="50" r="40" fill="none" stroke-width="9"/>
      <circle class="bar" cx="50" cy="50" r="40" fill="none" stroke-width="9" stroke-linecap="round"
        stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"/>
    </svg>
    <span class="label"><span><span class="pct">${p.today.wirdDone ? t.done : pct + '%'}</span>${escapeHtml(t.wird)}</span></span>
  </div>
  <div class="stats">
    <span class="muted">${escapeHtml(t.wird)}: ${escapeHtml(p.wird.amount)} ${escapeHtml(unit)}</span>
    <span>${escapeHtml(t.points)}: <b>${escapeHtml(t.points_(p.points))}</b></span>
    <span>${escapeHtml(t.run)}: <b>${escapeHtml(t.days(p.mudawama.currentRun))}</b>
      <span class="muted">(${escapeHtml(p.mudawama.keptDays)} ${escapeHtml(t.kept)})</span></span>
    <span class="muted">${escapeHtml(t.khatma)}: ${escapeHtml(p.khatma.currentPercent)}%</span>
  </div>
</div>
<h3>${escapeHtml(t.medals)}</h3>${medals}${recs}`;
  }
}

/** Register <mutanafisoon-card> once (no-op outside browsers). */
export function defineMutanafisoonCard(tag = CARD_TAG): boolean {
  const reg = (globalThis as { customElements?: CustomElementRegistry }).customElements;
  if (!reg || typeof HTMLElement === 'undefined') return false;
  if (!reg.get(tag)) reg.define(tag, tag === CARD_TAG ? MutanafisoonCard : class extends MutanafisoonCard {});
  return true;
}
