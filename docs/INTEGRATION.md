# دليل التضمين · Integration guide

[العربية](#العربية) · [English](#english)

---

## العربية

«متنافسون» طبقة تحفيز تضيفها لتطبيقك القرآني: نقاط على **الوفاء بالورد الذي يختاره القارئ لنفسه**، ومداومة رحيمة، وأوسمة لا تُسحب، وبشارات من أحاديث مخرّجة. لا لوحة صدارة، ولا خصم، ولا عدّاد حسنات.

### ثلاث طرق للتضمين

**1) الحزمة (المتصفح وNode)** — الحالة تُحفظ على جهاز القارئ:

```bash
npm i https://github.com/ahmad141922/mutanafisoon/releases/download/v0.2.0/tajweedoo-mutanafisoon-0.2.0.tgz
```

(الحزمة لم تُنشر على npm بعد؛ هذا ملف الإصدار من GitHub.)

```ts
import { createMutanafisoon, LocalStorageAdapter } from '@tajweedoo/mutanafisoon';

const engine = createMutanafisoon({
  storage: new LocalStorageAdapter(),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  locale: 'ar', // أو 'en' — البشارات تبقى عربية دائمًا
});

await engine.track({ learnerId: 'u_7f3a', type: 'wird.set', wird: { amount: 5, unit: 'ayat' } });
const recognitions = await engine.track({ learnerId: 'u_7f3a', type: 'reading.completed', ref: '2:1-5' });
const progress = await engine.getProgress('u_7f3a');
```

**2) سكربت مباشر** — نزّل [mutanafisoon.global.js](https://github.com/ahmad141922/mutanafisoon/releases/download/v0.2.0/mutanafisoon.global.js) وضعه على موقعك. يعرّف `window.Mutanafisoon` والبطاقة `<mutanafisoon-card>`:

```html
<script src="/mutanafisoon.global.js"></script>
<mutanafisoon-card id="card"></mutanafisoon-card>
<script>
  const engine = Mutanafisoon.createMutanafisoon({ storage: new Mutanafisoon.LocalStorageAdapter() });
  engine.getProgress('u_7f3a').then((p) => (document.getElementById('card').progress = p));
</script>
```

**3) الواجهة المستضافة (REST)** — الحالة على خوادمنا، وتحتاج مفتاحًا (اطلبه من صفحة الهبوط). المفتاح يبقى على خادمك فقط. التفاصيل في [API.md](API.md)، ومثال خادم Node في `examples/node/server.ts`.

### الأحداث<a id="events"></a>

| النوع | الحقول | الأثر |
| --- | --- | --- |
| `mushaf.opened` | — | +1 مرة في اليوم |
| `reading.completed` | `ref?` `pages?` (≤604) `minutes?` (≤1440) `mode?` (`bedtime`\|`qiyam`) | فتح للمصحف + يجمع آيات/صفحات/دقائق اليوم + يغطي الختمة + إتمام السور + بشارات الأوقات |
| `wird.set` | `wird: { amount > 0, unit: ayat\|pages\|minutes }` | يحفظ الورد |
| `review.completed` | `ref?` `pages?` `minutes?` | مثل القراءة + 2 مرة في اليوم + بشارة التعاهد |
| `lesson.completed` | — | +2 مرة في اليوم + بشارة |
| `practice.completed` | `struggled?` `corrections?` | بشارة المشقة إن `struggled` أو `corrections ≥ 3` |
| `memorization.verified` | `ref` (إلزامي) | بشارة الكهف إن غطّى 18:1–10 أو 18:101–110 |
| `halaqa.attended` | `groupId?` | بشارة الحلقة |

كل حدث يقبل `id` (المكرر يُتجاهل، ويُحفظ طوال نافذة الأيام السبعة؛ **أرسله دائمًا** حتى تكون إعادة المحاولة آمنة) و`at` (ISO؛ حتى 7 أيام في الماضي). كمية الورد عدد صحيح ≥ 1. والمرجع حتى 20 جزءًا.

**المنطقة الزمنية** تُثبَّت لكل مستخدم من أول حدث، ولا تتغير إلا مرة كل 24 ساعة (للمسافر)، حتى لا يكسب أحد أيامًا بتبديل المنطقة.
المراجع: `"2:255"`، `"2:1-20"`، `"2:280-3:10"`، `"67"`، `"32, 67"`. **لا تُرسل نص القرآن أبدًا**، المراجع فقط.

### الخيارات

| الخيار | الافتراضي | ملاحظات |
| --- | --- | --- |
| `storage` | ذاكرة مؤقتة | `LocalStorageAdapter`، أو محوّل AsyncStorage في `examples/react-native` |
| `timeZone` | `UTC` | منطقة المستخدم (IANA) |
| `locale` | `ar` | `en` لعناوين النقاط والأوسمة والاستدراك والعودة |
| `strict` | `true` | `false`: الأحداث الخاطئة تُتجاهل بدل الرفض |
| `maxGapDays` | 3 | لا يقل عن 2 (رحمة) |
| `istidrakWindowDays` | 3 | |
| `defaultWird` | آية واحدة | أي قراءة |
| `points` | `opened 1, wird 10, istidrak 5, review 2, lesson 2, khatma 50` | قيم ≥ 0 |
| `medals` / `includeDefaultMedals` | الأوسمة الـ11 | لا يُقبل وسام فيه ذكر للأجر |
| `bisharat` | `{ enabled: true, perDay: 2, disabled: [] }` | `perDay` من 1 إلى 3 |
| `nightStartHour` / `nightEndHour` | 18 / 5 | |
| `prayerTimes` | — | `(day, tz) => ({ maghrib, fajr })` بالساعات العشرية؛ يتقدّم على الساعات الثابتة |
| `now` | `() => new Date()` | للاختبارات |

### الخصوصية
- `learnerId` معرّف مستعار بالنمط `^[\w.:-]{1,128}$`. البريد ورقم الهاتف مرفوضان: الأرقام البحتة من 7 إلى 15 خانة، أو مقطع أرقام (بين `_` أو `:`) من 9 خانات يبدأ بصفر أو لا يزيد على 12 خانة. الأفضل بصمة مملّحة مثل `u_7f3a…` (انظر `learnerIdFor` في `examples/node/server.ts`).
- وضعا `bedtime` و`qiyam` يفعّلهما المتعلّم بنفسه.
- حق المحو: `engine.erase(id)` أو `DELETE /v1/learners/:id`.

### تنبيه شرعي عن الحلقات
نص البشارة 17 «في بيت من بيوت الله». الحلقات عن بُعد محل نظر شرعي؛ إن كان تطبيقك يقدّم حلقات عن بُعد فقط فعطّلها: `bisharat: { disabled: ['halaqa'] }`.

### ما اختُبر فعلًا
- الحزمة: Node 24 (اختبارات vitest)، والمتصفح (Chromium عبر صفحة الهبوط)، وبطاقة الواجهة عبر happy-dom.
- React Native: محوّل AsyncStorage مختبَر بمحاكٍ في Node فقط، **لم يُجرَّب على جهاز بعد**.
- الواجهة: محاكي D1 فوق `node:sqlite`، ثم `wrangler dev` محليًا (طلب مفتاح ← موافقة ← أحداث ← تقدّم ← محو ← إيقاف).
- حجم `mutanafisoon.global.js`: نحو 66 KB، و19 KB تقريبًا بعد gzip.

---

## English

Mutanafisoon is a motivation layer for Quran apps: points for **keeping the wird the learner chose**, merciful constancy (mudawama), medals that are never taken away, and bisharat from authenticated hadith. No leaderboard, no deductions, no reward counter.

### Three ways to integrate

1. **Package** (browser, Node) — state lives on the reader's device. Not on the npm registry yet: `npm i https://github.com/ahmad141922/mutanafisoon/releases/download/v0.2.0/tajweedoo-mutanafisoon-0.2.0.tgz`, then `createMutanafisoon({ storage, timeZone, locale })`, `track(event)`, `getProgress(id)`, `erase(id)`.
2. **Script tag** — download [mutanafisoon.global.js](https://github.com/ahmad141922/mutanafisoon/releases/download/v0.2.0/mutanafisoon.global.js) and host it yourself; it exposes `window.Mutanafisoon` and registers `<mutanafisoon-card>` (Shadow DOM, RTL by default, `lang="en"` for LTR; theme with `--mtn-bg`, `--mtn-ink`, `--mtn-muted`, `--mtn-accent`, `--mtn-gold`, `--mtn-track`, `--mtn-radius`, `--mtn-font`).
3. **Hosted REST API** — request a key on the landing page; keep it on your server. See [API.md](API.md) and `examples/node/server.ts`.

The events table, options and privacy rules are the same as in the Arabic section above. Always send an event `id` (de-duplicated across the 7-day late window). Wird amounts are whole numbers ≥ 1. Each learner's time zone is pinned on first use and can change at most once per 24 h. Learner ids must be pseudonymous; ids containing a phone-like digit segment are rejected — use a salted hash. `locale: 'en'` switches points, medals, istidrak, surah and welcome texts to English; **bisharat always stay in Arabic** with their hadith, takhrij and source link.

**Recognitions** returned by `track()`: `points`, `wird-kept`, `istidrak`, `medal`, `welcome-back`, `surah-complete`, `khatma`, `bishara` — each with a ready-to-show `message`.

**Halaqa note:** bishara 17 says "in one of the houses of Allah". Remote circles are a matter of scholarly consideration; disable it with `bisharat: { disabled: ['halaqa'] }` if your circles are remote-only.

**What has been tested:** Node 24 (vitest), the browser bundle in Chromium (landing page demo), the card under happy-dom, the React Native AsyncStorage adapter with a fake store in Node only (not yet on a device), the Worker against a D1 mock on `node:sqlite` and end-to-end under `wrangler dev`. Bundle: ~66 KB, ~19 KB gzipped.
