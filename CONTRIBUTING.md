# المساهمة · Contributing

حيّاك الله. أنفع المساهمات الآن: بلاغ عن خطأ، وتجربة المحرّك في تطبيقك، ومراجعة نصوص البشارات وتخريجها.

## قبل أن تبدأ
- اقرأ [الميثاق](CHARTER.md). التغيير الذي يخالفه لا يُقبل هنا وإن كان الكود سليمًا.
- للتغييرات الكبيرة افتح Issue أولًا، حتى نتفق على الفكرة قبل أن تتعب في الكود.

## نصوص البشارات
لا تُعدَّل نصوص الأحاديث ولا تخريجها ولا روابطها في طلب دمج مباشر. افتح Issue من قالب «مراجعة بشارة»، واذكر المصدر ورقم الحديث والحكم عليه ومن حكم به. ولا تُضاف بشارة إلا بعد مراجعة، ولا يُقبل حديث ضعيف.

## التشغيل
```bash
npm ci
npm test            # Node ≥ 22.5 (API tests use node:sqlite)
npm run typecheck
npm run build
```
كل إصلاح يصحبه اختبار يفشل من دونه. والكود وتعليقاته بالإنجليزية، والنصوص الظاهرة للقارئ بالعربية أولًا.

## الرخصة
ما تقدّمه للمشروع يكون برخصة Apache-2.0 (البند 5 من الرخصة)، ولا نطلب توقيع اتفاقية منفصلة.

---

**In English.** Read the [charter](CHARTER.md) first; changes that break it are not merged. Open an issue before large changes. Never edit hadith text, takhrij or source links in a pull request: open a "bishara review" issue with the source and grading. Every fix needs a test. Contributions are under Apache-2.0 (section 5).
