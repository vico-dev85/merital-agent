import fs from 'node:fs';
import path from 'node:path';
import type { ShopFacts } from '../../core/types';

const KNOWLEDGE_DIR = path.join(process.cwd(), 'lib', 'agents', 'tenants', 'merital', 'knowledge');

function readMarkdown(file: string): string {
  return fs.readFileSync(path.join(KNOWLEDGE_DIR, file), 'utf-8');
}

function extractSection(markdown: string, heading: string): string {
  const lines = markdown.split('\n');
  const out: string[] = [];
  let capturing = false;
  const headingRegex = new RegExp(`^#+\\s+${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  for (const line of lines) {
    if (headingRegex.test(line)) {
      capturing = true;
      continue;
    }
    if (capturing && /^#+\s/.test(line)) {
      break;
    }
    if (capturing) out.push(line);
  }
  return out.join('\n').trim();
}

const CORE_POLICY_FACTS: ShopFacts = {
  warranty: `מריטל נותנת 12 חודשי אחריות על מערכות עיקריות (אוסמוזה הפוכה, מיני בר, מערכות נגד אבנית). על פילטרים ונורות UV האחריות היא 3 חודשים בלבד. חשוב: האחריות תקפה רק אם ההתקנה בוצעה על ידי טכנאי מורשה מטעם מריטל. תיקונים לא מאריכים את תקופת האחריות.`,

  shipping: `יש משלוח חינם בהזמנות מעל ₪249. מתחת לזה — נקודת איסוף UPS ₪25 (2-5 ימי עסקים), שליח עד הבית ₪39 או ₪25 בהזמנה מעל 249 ₪ (3-5 ימי עסקים), או איסוף עצמי חינם מפתח תקווה/כפר סבא בתיאום מראש. בסופ"ש לא שולחים. חבילה שלא נאספה תוך 48 שעות - קנס ₪25.`,

  returns: `ביטול עסקה לפי חוק הגנת הצרכן. החזר כספי מתבצע לאמצעי התשלום המקורי. בקשת ביטול דרך טופס ייעודי באתר. קופון אחד בלבד לעסקה — לא ניתן לצרף קודי הטבה.`,

  hours: `ראשון-חמישי: עד 20:00 (מענה בוואטסאפ 09:00-18:00). שישי: 09:00-14:00. שבת: סגור.`,

  contact: `מריטל — ספיר 38, פתח תקווה. טלפון 072-2358877. וואטסאפ 055-9661561. איסוף עצמי בתיאום מראש: 054-4515652 (יעקב). שירות בכל הארץ, פוקוס במרכז.`,

  about_store: `מריטל היא חנות משפחתית לטיהור מים שפועלת מ-1999, מעל 25 שנה. הבעלים והטכנאי הראשי הוא יעקב. לא רשת אוטומטית — צוות קטן, שירות אישי. מיקום: ספיר 38, פתח תקווה. שירות בכל הארץ.`,
};

let cachedFacts: ShopFacts | null = null;

export function loadMeritalShopFacts(): ShopFacts {
  if (cachedFacts) return cachedFacts;

  const domainMd = readMarkdown('domain.md');
  const troubleshootingMd = readMarkdown('troubleshooting.md');

  const facts: ShopFacts = {
    ...CORE_POLICY_FACTS,

    ro_basics: extractSection(domainMd, 'RO \\(Reverse Osmosis\\) Basics|אוסמוזה הפוכה|ro_basics') ||
      'אוסמוזה הפוכה היא שיטת סינון שמעבירה את המים דרך ממברנה דקה שמסננת כ-99% מהמומסים, כולל מינרלים, כלור, חיידקים ומזהמים. יעילה במיוחד באזורים עם מים קשים.',

    softening_vs_scale: extractSection(domainMd, 'Softening vs|ריכוך vs אבנית|softening_vs_scale') ||
      'בישראל רוב הלקוחות שאומרים "ריכוך מים" בעצם צריכים מערכת נגד אבנית — לא מרכך אמיתי (ion exchange). מערכת נגד אבנית (Amiad, KalyxX, Siliphos) מונעת הצטברות אבנית בצנרת ובמכשירים. מרכך אמיתי עם מלח דורש התקנה עם תחזוקה שוטפת, ובדרך כלל לא מתאים לדירה ישראלית ממוצעת.',

    filters_and_lifecycle: extractSection(domainMd, 'Filter Types|filters_and_lifecycle|החלפת פילטרים') ||
      'בדרך כלל: פילטר משקעים כל 6 חודשים, פילטר פחם כל 6-12 חודשים, ממברנת אוסמוזה כל 2-3 שנים. סימנים שצריך להחליף: זרימה חלשה, טעם שונה, מים עכורים אחרי החלפה שלא חולפת.',

    water_quality_issues: extractSection(domainMd, 'Water Quality|water_quality_issues|בעיות איכות') ||
      'תסמינים נפוצים: מים עכורים (בדרך כלל אוויר בצנרת אחרי החלפת פילטר), טעם רע (פחם מלא), ריח (חיידקים או אבנית), לחץ נמוך (מיכל לא מלא או פילטר סתום).',

    troubleshooting_cloudy_water: extractSection(troubleshootingMd, 'Cloudy Water|מים עכורים') ||
      'זה קורה בימים הראשונים אחרי החלפת פילטר — בועות אוויר קטנות מלכודות במערכת. הרץ את הברז 3-4 דקות, המים יתבהרו. אם זה לא משתפר עד מחר, תחזור ונבדוק.',

    troubleshooting_low_pressure: extractSection(troubleshootingMd, 'Low Pressure|לחץ נמוך') ||
      'בדוק קודם אם מיכל האחסון מלא. אם לא — זו בעיית לחץ או חסימה. אם כן — ייתכן שהפילטר האחרון סתום. שאל איזו מערכת יש לו ומתי הוחלפו הפילטרים לאחרונה.',

    troubleshooting_taste: extractSection(troubleshootingMd, 'Bad Taste|טעם רע') ||
      'לרוב זה פילטר פחם שהגיע לסוף חייו. צריך להחליף את סט הפילטרים. אם זה מערכת אוסמוזה — חיטוי המיכל מומלץ אחת לשנתיים.',

    troubleshooting_smell: extractSection(troubleshootingMd, 'Bad Smell|ריח') ||
      `ריח רע במים יכול להיות מכמה סיבות, והפתרון תלוי בסוג הריח:

1. **ריח ביצים רקובות / גופרית** — זה מצביע על H2S (מי גופרית) שמגיע מהבארות המקומיות או ממערכת הצנרת. זה **לא** ייפתר על ידי פילטר פחם רגיל. הפתרון הוא **מערכת אוסמוזה הפוכה** (ROP DOMO, Aquaphor Morion) או מערכת ייעודית לגופרית. חפש בקטגוריה ro/main_unit.

2. **ריח כלור** — זה לרוב מי העירייה, פילטר פחם פעיל פשוט מסיר את זה. כל פילטר inline עם פחם יספיק.

3. **ריח עובש / ריח חריף** — זה בדרך כלל חיידקים במיכל האחסון. חיטוי המיכל + החלפת סט פילטרים יפתור.

**הוראה לסוכן**: כשלקוח מתלונן על ריח, שאל אחת שאלה קצרה לזהות את סוג הריח ("יותר כמו ביצים / כלור / עובש?"), אחר כך המלץ על הפתרון הספציפי. אל תציע פילטר מקרר לבעיית ריח — זה לא הפתרון.`,

    troubleshooting_leak: extractSection(troubleshootingMd, 'Leak|נזילה') ||
      'למערכת אוסמוזה/תת-כיורית: סגור את ברז כניסת המים הקטן (כחול או כרום) מתחת לכיור, סגור את הברז שעל ראש מיכל האחסון, ופתח את ברז המים לרגע כדי לשחרר לחץ. למיני בר: סגור ברז כניסה ונתק חשמל מיד (בידיים יבשות).',

    troubleshooting_no_hot_water: extractSection(troubleshootingMd, 'No Hot Water|בלי מים חמים') ||
      'במיני בר: בדוק אם החימום דלוק (יש מנורה?). אם כן, ייתכן שאלמנט חימום הגיע לסוף חייו — צריך טכנאי.',

    troubleshooting_scale_complaint: extractSection(troubleshootingMd, 'Scale Complaint|אבנית|התלונה על אבנית') ||
      'אם יש תלונה על אבנית אחרי התקנת מערכת נגד אבנית — שאל: תוך כמה זמן מההתקנה? איפה בדיוק (קומקום? בוילר? כל הבית?). זה חשוב כי מערכות שונות מטפלות באזורים שונים.',
  };

  cachedFacts = facts;
  return facts;
}
