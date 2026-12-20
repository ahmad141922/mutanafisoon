# متنافسون · Mutanafisoon

«وَفِى ذَٰلِكَ فَلْيَتَنَافَسِ ٱلْمُتَنَـٰفِسُونَ» (المطففين 26)

طبقة تحفيز خفيفة ومفتوحة المصدر لتطبيقات القرآن. التنافس هنا بين المرء ونفسه: **لا لوحة صدارة**.

A light, open motivation layer for Quran apps. The competition is with yourself: **no leaderboard**.

- نقاط على **الوفاء بالورد الذي يحدده القارئ لنفسه**، لا على الكمية.
- مداومة رحيمة: لا تنكسر إلا إن طال الغياب، واستدراك لما فات، وترحيب بعد العودة بلا لوم.
- أوسمة لا تُسحب، وختمة تُتابَع بالمراجع فقط (لا يُرسل نص القرآن).
- 17 بشارة من أحاديث مخرّجة، تظهر في وقتها (قبل النوم، الجمعة، الليل…)، بنصها وتخريجها ورابط مصدرها.

## الأجزاء · Parts

| | |
| --- | --- |
| `src/` | حزمة TypeScript بلا اعتمادات تشغيل (`@tajweedoo/mutanafisoon`) — المتصفح وNode. ومحوّل React Native في `examples/` مختبَر بمحاكٍ فقط، لا على جهاز |
| `api/` | واجهة مستضافة على Cloudflare Workers + D1 بمفاتيح API |
| `landing/` | صفحة الهبوط (عربي/إنجليزي) بعرض حي للمحرّك، و`admin.html` للموافقة على طلبات المفاتيح |
| `examples/` | React hook، ومحوّل AsyncStorage لـ React Native، وخادم Node يستعمل `createClient` |
| `docs/` | [INTEGRATION.md](docs/INTEGRATION.md) · [API.md](docs/API.md) |

## روابط حيّة · Live

- Landing: https://mutanafisoon.tajweedoo.com
- API: https://mutanafisoon-api.tajweedoo.com/v1/health

> **الحالة · Status:** مفتوح المصدر منذ 0.2.0 برخصة Apache-2.0. الإصدار ما زال 0.x، فقد تتغيّر الواجهة بين إصدار وآخر، ويُذكر ذلك في [CHANGELOG](CHANGELOG.md). · Open source since 0.2.0; still 0.x, so the API may change between minor versions.

## البدء السريع · Quick start

```bash
npm i https://github.com/ahmad141922/mutanafisoon/releases/download/v0.2.0/tajweedoo-mutanafisoon-0.2.0.tgz
```

الحزمة لم تُنشر على npm بعد، فثبّتها من ملف الإصدار. · Not on the npm registry yet; install the release file.

```ts
import { createMutanafisoon, LocalStorageAdapter } from '@tajweedoo/mutanafisoon';

const engine = createMutanafisoon({ storage: new LocalStorageAdapter(), timeZone: 'Africa/Cairo', locale: 'ar' });
await engine.track({ learnerId: 'u_7f3a', type: 'wird.set', wird: { amount: 5, unit: 'ayat' } });
const recognitions = await engine.track({ learnerId: 'u_7f3a', type: 'reading.completed', ref: '2:1-5' });
// → [{ type: 'points', message: '+1 نقطة — فتح المصحف' }, { type: 'wird-kept', … }, { type: 'bishara', id: 'harf', hadith, takhrij, sourceUrl }, …]
```

## الميثاق · Charter (enforced in code)

التفصيل ومواضع الفرض في الكود: [CHARTER.md](CHARTER.md).

1. لا رقم يُنسب إلى الأجر — أي label أو وسام فيه «حسنة/أجر/ثواب» أو hasanat/ajr/thawab يُرفض بـ `CharterError`.
2. لا لوحة صدارة ولا مقارنة بين المستخدمين، لا في الحزمة ولا في الـ API.
3. لا خصم نقاط، ولا سحب أوسمة، ولا رسائل تخويف.
4. `maxGapDays ≥ 2`، وقيم النقاط ≥ 0.
5. معرّفات مستعارة فقط، والمراجع لا النصوص، وحق المحو.
6. وضعا «قبل النوم» و«القيام» باختيار القارئ.
7. لا صناديق عشوائية ولا مكافآت متغيرة.

## التطوير · Development

```bash
npm i
npm test          # vitest: package + API (D1 mock on node:sqlite, Node ≥ 22.5)
npm run typecheck
npm run build     # dist/ + dist/mutanafisoon.global.js (copied to landing/)
```

Local API: `cd api && npm i && cp .dev.vars.example .dev.vars`, then
`npx wrangler d1 execute mutanafisoon --local --file=schema.sql` and `npx wrangler dev`.
On Windows with a long project path, add `--persist-to <short path>` to both commands (workerd's SQLite fails on paths > 260 chars).
End-to-end check: `node api/scripts/smoke.mjs http://127.0.0.1:8787 <ADMIN_TOKEN>`.

## المساهمة · Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md)

## الرخصة · License

[Apache-2.0](LICENSE) © 2026 Tajweedoo — see [NOTICE](NOTICE). الميثاق ليس شرطًا في الرخصة، لكنه شرط للمساهمة هنا ولاستعمال الاسم. · The charter is not a license condition; it governs contributions here and use of the name.
