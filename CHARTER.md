# الميثاق · Charter

هذا الميثاق هو سبب وجود المشروع. وهو **ليس شرطًا في الرخصة**: الكود برخصة Apache-2.0، ولك أن تعدّله كما تشاء. لكنه شرط لقبول أي مساهمة في هذا المستودع، وشرط لحمل اسم «متنافسون».

| # | القاعدة | أين تُفرض في الكود | نوعها |
| --- | --- | --- | --- |
| 1 | لا رقم يُنسب إلى الأجر أو الحسنات | `src/charter.ts` (`findRewardTerm`)، و`assertCharter` في `src/engine.ts` على كل نص مولَّد | اختيار ورعي |
| 2 | لا لوحة صدارة ولا مقارنة بين المستخدمين | لا دالة ولا مسار يعيد أكثر من مستخدم؛ `test/charter.test.ts` و`api/test/api.test.ts` | اختيار تربوي |
| 3 | لا خصم نقاط، ولا سحب أوسمة، ولا تخويف | العدّادات تزيد ولا تنقص في `src/engine.ts` | اختيار تربوي |
| 4 | `maxGapDays ≥ 2`، وقيم النقاط ≥ 0 | `checkCharter` | اختيار تربوي |
| 5 | معرّفات مستعارة، ومراجع الآيات لا نصوصها، وحق المحو | `learnerIdProblem`، و`erase()` | خصوصية |
| 6 | وضعا «قبل النوم» و«القيام» يفعّلهما القارئ بنفسه | الحقل `mode` لا يُستنتج من الوقت | خصوصية |
| 7 | لا صناديق عشوائية، ولا مكافآت متغيرة، ولا رهان | لا استعمال للعشوائية في منح أي شيء | اختيار تربوي |

ونصوص الأحاديث مستثناة من القاعدة الأولى لأنها نقل لا إنشاء. ولا يُغيَّر حرف منها ولا من تخريجها إلا بمراجعة، ويحرس ذلك اختبار في `test/charter.test.ts`.

## حدود الفحص الآلي

فحص الألفاظ يعرف قائمة محددة من الكلمات العربية واللاتينية، فهو فحص إعدادات لا شهادة شرعية. وقد يفوته تعبير جديد، أو يرفض لفظًا بريئًا. بلاغك عن الحالتين مساهمة مفيدة.

## الاسم

إن نشرت نسخة معدّلة تخالف إحدى القواعد السبع، كأن تضيف لوحة صدارة أو عدّاد حسنات، فانشرها باسم آخر، ولك أن تذكر أنها مبنية على «متنافسون». الرخصة نفسها (البند 6) لا تمنح حقًا في الاسم، والبند 4(ب) يوجب بيان الملفات التي عدّلتها.

---

**In English.** This charter is not part of the license: the code is Apache-2.0 and you may change it freely. It is the condition for contributions to this repository and for using the name *Mutanafisoon*. (1) No number is ever attributed to divine reward. (2) No leaderboards or comparison between users. (3) No deductions, no medals taken away, no fear messages. (4) `maxGapDays ≥ 2`, points ≥ 0. (5) Pseudonymous ids, ayah references instead of text, right to erasure. (6) Bedtime and qiyam modes are opt-in. (7) No random or variable rewards. If your fork breaks one of these, please publish it under another name.
