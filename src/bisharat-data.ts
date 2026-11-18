/**
 * The 17 bisharat, reviewed and accepted by Ahmad (Tajweedoo).
 * DO NOT edit any hadith text, takhrij or source link without his review.
 * Messages stay in Arabic in every locale.
 */
import type { Bishara } from './types.js';

export const BISHARAT: readonly Bishara[] = Object.freeze([
  {
    "id": "harf",
    "row": 1,
    "trigger": "daily-reading",
    "priority": 90,
    "cooldownDays": 1,
    "message": "قرأتَ اليوم من كتاب الله. قال ﷺ: «من قرأ حرفًا من كتاب الله فله به حسنة، والحسنة بعشر أمثالها». نسأل الله أن يتقبّل منك.",
    "hadith": "«من قرأ حرفًا من كتاب الله فله به حسنة، والحسنة بعشر أمثالها، لا أقول الم حرف، ولكن ألف حرف ولام حرف وميم حرف» (عن ابن مسعود)",
    "takhrij": "الترمذي 2910، وصححه الألباني (صحيح الترمذي 2910)",
    "sourceUrl": "https://surahquran.com/Hadith-59613.html",
    "status": "accepted"
  },
  {
    "id": "adwamuha",
    "row": 2,
    "trigger": "wird-kept-week",
    "priority": 40,
    "cooldownDays": 7,
    "message": "حافظتَ على وردك. قال ﷺ: «أحب الأعمال إلى الله أدومها وإن قل». القليل الدائم خير، فاثبت عليه.",
    "hadith": "«سددوا وقاربوا، واعلموا أن لن يدخل أحدكم عمله الجنة، وأن أحب الأعمال أدومها إلى الله وإن قل» (عن عائشة)",
    "takhrij": "البخاري 6464؛ وبلفظ «أحب الأعمال إلى الله أدومها وإن قل»: البخاري 6465 ومسلم 783 (صحيح الجامع 163)",
    "sourceUrl": "https://dorar.net/hadith/sharh/113728",
    "status": "accepted"
  },
  {
    "id": "taahudu",
    "row": 3,
    "trigger": "review",
    "priority": 50,
    "cooldownDays": 3,
    "message": "أتممتَ مراجعتك. أوصى النبي ﷺ: «تعاهدوا القرآن». مراجعتك اليوم من هذا التعاهد.",
    "hadith": "«تعاهدوا القرآن، فوالذي نفسي بيده لهو أشد تفصيًا من الإبل في عقلها» (عن أبي موسى)",
    "takhrij": "البخاري 5033، ومسلم 791",
    "sourceUrl": "https://hadithprophet.com/hadith-35598.html",
    "status": "accepted"
  },
  {
    "id": "yatataatau",
    "row": 4,
    "trigger": "struggle",
    "priority": 45,
    "cooldownDays": 3,
    "message": "القراءة صعبة عليك؟ قال ﷺ: «والذي يقرأ القرآن ويتتعتع فيه وهو عليه شاق له أجران». تعبك في التعلّم مرجوّ الأجر، فاستمر.",
    "hadith": "«الماهر بالقرآن مع السفرة الكرام البررة، والذي يقرأ القرآن ويتتعتع فيه، وهو عليه شاق، له أجران» (عن عائشة)",
    "takhrij": "متفق عليه (مسلم 798)؛ رياض الصالحين 994",
    "sourceUrl": "https://sunnah.com/riyadussalihin:994",
    "status": "accepted"
  },
  {
    "id": "khayrukum",
    "row": 5,
    "trigger": "lesson",
    "priority": 55,
    "cooldownDays": 3,
    "message": "أتممتَ درسًا في تعلّم القرآن. قال ﷺ: «خيركم من تعلم القرآن وعلمه». نسأل الله أن يجعلك من أهله.",
    "hadith": "«خيركم من تعلم القرآن وعلمه» (عن عثمان)",
    "takhrij": "البخاري 5027",
    "sourceUrl": "https://hadithprophet.com/hadith-35592.html",
    "status": "accepted"
  },
  {
    "id": "shafian",
    "row": 6,
    "trigger": "surah-complete",
    "priority": 80,
    "cooldownDays": 7,
    "message": "قال ﷺ: «اقرؤوا القرآن فإنه يأتي يوم القيامة شفيعًا لأصحابه». نسأل الله أن يجعله شفيعًا لك.",
    "hadith": "«اقرؤوا القرآن فإنه يأتي يوم القيامة شفيعًا لأصحابه» (عن أبي أمامة)",
    "takhrij": "مسلم 804",
    "sourceUrl": "https://dorar.net/h/1Ahr4Fxg",
    "status": "accepted"
  },
  {
    "id": "zahrawain",
    "row": 7,
    "trigger": "zahrawain",
    "priority": 20,
    "cooldownDays": 1,
    "message": "أتممتَ سورة {surah}. قال ﷺ: «اقرؤوا الزهراوين البقرة وسورة آل عمران… اقرؤوا سورة البقرة فإن أخذها بركة». نسأل الله أن يبارك لك.",
    "hadith": "«اقرؤوا الزهراوين البقرة وسورة آل عمران، فإنهما تأتيان يوم القيامة كأنهما غمامتان... تحاجان عن أصحابهما، اقرؤوا سورة البقرة فإن أخذها بركة، وتركها حسرة، ولا تستطيعها البطلة» (عن أبي أمامة)",
    "takhrij": "مسلم 804",
    "sourceUrl": "https://dorar.net/h/1Ahr4Fxg",
    "status": "accepted"
  },
  {
    "id": "baqarah-house",
    "row": 8,
    "trigger": "baqarah-house",
    "priority": 21,
    "cooldownDays": 1,
    "message": "قال ﷺ: «إن الشيطان ينفر من البيت الذي تقرأ فيه سورة البقرة».",
    "hadith": "«لا تجعلوا بيوتكم مقابر، إن الشيطان ينفر من البيت الذي تقرأ فيه سورة البقرة» (عن أبي هريرة)",
    "takhrij": "مسلم 780",
    "sourceUrl": "https://hadithanswers.com/?p=31107",
    "status": "accepted"
  },
  {
    "id": "khawatim",
    "row": 9,
    "trigger": "khawatim-night",
    "priority": 15,
    "cooldownDays": 1,
    "message": "قرأتَ خواتيم البقرة الليلة. قال ﷺ: «من قرأهما في ليلة كفتاه». نسأل الله أن يكفيك.",
    "hadith": "«الآيتان من آخر سورة البقرة من قرأهما في ليلة كفتاه» (عن أبي مسعود)",
    "takhrij": "البخاري 4008 و5009، ومسلم 807",
    "sourceUrl": "https://surahquran.com/Hadith-98792.html",
    "status": "accepted"
  },
  {
    "id": "kursi-bedtime",
    "row": 10,
    "trigger": "kursi-bedtime",
    "priority": 10,
    "cooldownDays": 1,
    "message": "قرأتَ آية الكرسي قبل نومك. نسأل الله أن يحفظك حتى تصبح.",
    "hadith": "«إذا أويت إلى فراشك فاقرأ آية الكرسي، لن يزال معك من الله حافظ، ولا يقربك شيطان حتى تصبح». قاله الآتي لأبي هريرة، فقال النبي ﷺ: «صدقك وهو كذوب، ذاك شيطان»",
    "takhrij": "البخاري 5010 و3275 (معلّقًا)",
    "sourceUrl": "https://surahquran.com/Hadith-1613.html",
    "status": "accepted"
  },
  {
    "id": "sajda-mulk",
    "row": 11,
    "trigger": "sajda-mulk-bedtime",
    "priority": 11,
    "cooldownDays": 1,
    "message": "اقتديتَ الليلة بسنة نبيك ﷺ: كان لا ينام حتى يقرأ «الم تنزيل» و«تبارك».",
    "hadith": "«كان لا ينام حتى يقرأ الم تنزيل السجدة، وتبارك الذي بيده الملك» (عن جابر)",
    "takhrij": "الترمذي 2892، وصححه الألباني (صحيح الترمذي؛ السلسلة الصحيحة)",
    "sourceUrl": "https://surahquran.com/Hadith-65619.html",
    "status": "accepted"
  },
  {
    "id": "mulk",
    "row": 12,
    "trigger": "mulk",
    "priority": 30,
    "cooldownDays": 1,
    "message": "قرأتَ سورة الملك. قال ﷺ: «سورة من القرآن ثلاثون آية شفعت لرجل حتى غفر له». نسأل الله أن تكون شفيعة لك.",
    "hadith": "«إن سورة من القرآن ثلاثون آية شفعت لرجل حتى غفر له، وهي سورة تبارك الذي بيده الملك» (عن أبي هريرة)",
    "takhrij": "الترمذي 2891 (وقال: حسن)، وأبو داود 1400 (حسّنه الألباني)، وابن ماجه 3786، وأحمد 7975",
    "sourceUrl": "https://hadithprophet.com/hadith-61094.html",
    "status": "accepted"
  },
  {
    "id": "kahf-friday",
    "row": 13,
    "trigger": "kahf-friday",
    "priority": 12,
    "cooldownDays": 6,
    "message": "أتممتَ الكهف في يوم الجمعة. نسأل الله أن يضيء لك من النور ما بين الجمعتين.",
    "hadith": "«من قرأ سورة الكهف في يوم الجمعة أضاء له من النور ما بين الجمعتين» (عن أبي سعيد)",
    "takhrij": "صححه الألباني (صحيح الترغيب 736، صحيح الجامع 6470)؛ أخرجه البيهقي 6209 والحاكم 3392",
    "sourceUrl": "https://dorar.net/hadith/sharh/146478",
    "status": "accepted"
  },
  {
    "id": "kahf-memorized",
    "row": 14,
    "trigger": "kahf-memorized",
    "priority": 5,
    "cooldownDays": 30,
    "message": "أتممتَ حفظ العشر الأوائل من الكهف. قال ﷺ: «من حفظ عشر آيات من أول سورة الكهف عصم من الدجال».",
    "hadith": "«من حفظ عشر آيات من أول سورة الكهف عصم من الدجال». وفي رواية: «من آخر سورة الكهف» (عن أبي الدرداء)",
    "takhrij": "مسلم 809",
    "sourceUrl": "https://hadeethenc.com/ar/browse/hadith/6265",
    "status": "accepted"
  },
  {
    "id": "ikhlas",
    "row": 15,
    "trigger": "ikhlas",
    "priority": 60,
    "cooldownDays": 7,
    "message": "قرأتَ «قل هو الله أحد». قال ﷺ: «إنها لتعدل ثلث القرآن».",
    "hadith": "«والذي نفسي بيده إنها لتعدل ثلث القرآن» (عن أبي سعيد)",
    "takhrij": "البخاري 5013",
    "sourceUrl": "https://hadithprophet.com/hadith-35580.html",
    "status": "accepted"
  },
  {
    "id": "qiyam",
    "row": 16,
    "trigger": "qiyam",
    "priority": 8,
    "cooldownDays": 1,
    "message": "إن كانت قراءتك هذه في قيامك، فقد قال ﷺ: «من قام بعشر آيات لم يكتب من الغافلين». نسأل الله أن يكتبك من القانتين.",
    "hadith": "«من قام بعشر آيات لم يكتب من الغافلين، ومن قام بمائة آية كتب من القانتين، ومن قام بألف آية كتب من المقنطرين» (عن عبد الله بن عمرو)",
    "takhrij": "أبو داود 1398، وصححه الألباني (صحيح أبي داود 1398)؛ ابن خزيمة 1144، ابن حبان 2572؛ وحسّنه ابن حجر لشواهده",
    "sourceUrl": "https://hadithprophet.com/hadith-1190.html",
    "status": "accepted"
  },
  {
    "id": "halaqa",
    "row": 17,
    "trigger": "halaqa",
    "priority": 35,
    "cooldownDays": 3,
    "message": "قال ﷺ: «ما اجتمع قوم… يتلون كتاب الله ويتدارسونه بينهم إلا نزلت عليهم السكينة».",
    "hadith": "«ما اجتمع قوم في بيت من بيوت الله يتلون كتاب الله ويتدارسونه بينهم إلا نزلت عليهم السكينة، وغشيتهم الرحمة، وحفتهم الملائكة، وذكرهم الله فيمن عنده» (عن أبي هريرة)",
    "takhrij": "مسلم 2699 (ضمن حديث طويل)، وأبو داود 1455",
    "sourceUrl": "https://hadithprophet.com/hadith-1243.html",
    "status": "accepted"
  }
] as Bishara[]).map((b) => Object.freeze(b)) as readonly Bishara[];

export function getBishara(id: string): Bishara | undefined {
  return BISHARAT.find((b) => b.id === id);
}
