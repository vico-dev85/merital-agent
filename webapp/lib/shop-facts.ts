// Static facts about the merital.co.il shop, extracted from
// docs/research/04-merital-site-map.md (verified against the live site 2026-04-11).
//
// Used by the LLM decide layer to answer policy questions (warranty, shipping,
// returns, hours, location, owner) directly — without needing retrieval or
// escalating to a human. Edit this file when the cousin updates anything.

export const SHOP_FACTS = {
  // Identity
  name: 'מריטל',
  nameEn: 'Merital',
  founded: 1999,
  yearsInBusiness: '25+',
  owner: 'יעקב',
  ownerEn: 'Yaakov',
  positioning:
    'חנות משפחתית עם שירות אישי, לא רשת אוטומטית. צוות קטן שמכיר אותך בשם וזוכר את המערכת שהותקנה אצלך.',

  // Contact
  mainPhone: '072-2358877',
  whatsapp: '055-9661561',
  warehouseAddress: 'ספיר 38, פתח תקווה',
  warehouseAppointmentPhone: '054-4515652', // Yaakov direct for self-pickup arrangements

  // Hours
  hours: {
    sunThu: 'עד 20:00',
    fri: '09:00-14:00',
    sat: 'סגור',
    whatsappHours: 'ראשון-חמישי 09:00-18:00',
  },

  // Service area
  serviceArea: 'כל הארץ — מבאר שבע ועד חיפה, פוקוס במרכז הארץ',
  installationAvailable: true,

  // Shipping (₪)
  shipping: {
    pickupPoint: { cost: 25, freeAbove: 249, deliveryDays: '2-5 ימי עסקים' },
    courier: { cost: 39, costAboveThreshold: 25, freeAbove: null, deliveryDays: '3-5 ימי עסקים' },
    selfPickup: { cost: 0, locations: ['פתח תקווה', 'כפר סבא'], note: 'בתיאום מראש' },
    uncollectedPenalty: 25, // ₪ if package not collected within 48 hours
  },

  // Warranty
  warranty: {
    systemsMonths: 12, // main systems
    filtersAndBulbsMonths: 3, // consumables
    requiresAuthorizedInstall: true,
    repairsExtendWarranty: false,
  },

  // Returns / cancellation
  returns: {
    coolingOffPeriod: 'לפי חוק הגנת הצרכן',
    refundMethod: 'זיכוי לאמצעי התשלום המקורי',
    cancellationFormPath: '/page/ביטול_עסקה',
    couponRule: 'קופון אחד בלבד לעסקה, לא ניתן לצרף קודי הטבה',
  },

  // Self-help troubleshooting (extracted from /page/תקלות-טיהור-מים)
  troubleshooting: {
    leakRoOrUndersink:
      'סגור את ברז כניסת המים הקטן (כחול או כרום) מתחת לכיור, סגור את הברז שעל ראש מיכל האחסון, ופתח את ברז המים לרגע כדי לשחרר לחץ.',
    leakMiniBar:
      'סגור את ברז כניסת המים ונתק את החשמל מיד (בידיים יבשות).',
    cloudyMilkyWater:
      'בועות אוויר זעירות מלכודות בפילטר חדש - תופעה נורמלית שחולפת תוך מספר ימים. מלא כוס וחכה דקה — אם המים מתבהרים מלמטה למעלה, זה אוויר.',
    badTasteOrOdor:
      'פילטר פחם מלא או הצטברות חיידקים במיכל האחסון. החלף את סט הפילטרים. במערכות אוסמוזה — חיטוי המיכל מומלץ אחת לשנתיים.',
    weakRoFlow:
      'בדוק קודם אם מיכל האחסון מלא — אם לא, זו בעיית לחץ או חסימה.',
  },
} as const;

// A condensed Hebrew block for injection into the LLM system prompt.
// Keep this short — it's added to every productQA decide call.
export function shopFactsForPrompt(): string {
  return `מידע על החנות שאתה יכול להשתמש בו לענות ישירות (ללא צורך בהעברה):

זהות:
- מריטל - חנות משפחתית לטיהור מים, פועלת מ-1999 (מעל 25 שנה)
- בעלים וטכנאי ראשי: יעקב
- מיקום: ספיר 38, פתח תקווה (איסוף עצמי בתיאום)
- שירות בכל הארץ

שעות פעילות:
- ראשון-חמישי: עד 20:00 (וואטסאפ 09:00-18:00)
- שישי: 09:00-14:00
- שבת: סגור

משלוח:
- נקודת איסוף UPS: 25₪ (חינם מ-249₪)
- שליח עד הבית: 39₪ (25₪ מ-249₪)
- איסוף עצמי: חינם בתיאום מראש מפתח תקווה או כפר סבא
- זמני אספקה: 2-5 ימי עסקים לנקודת איסוף, 3-5 לשליח

אחריות:
- מערכות עיקריות: 12 חודשים מתאריך הקבלה או ההתקנה
- מסננים ונורות: 3 חודשים בלבד
- חובה התקנה ע"י טכנאי מורשה (אחרת אין אחריות)

החזרות וביטולים:
- ביטול לפי חוק הגנת הצרכן
- החזר לאמצעי התשלום המקורי
- בקשת ביטול דרך טופס ייעודי באתר

התקלות נפוצות שאתה יכול לעזור איתן (לפני העברה):
- מים עכורים/חלבי בפילטר חדש = בועות אוויר, נורמלי, חולף תוך ימים
- טעם רע = פילטר פחם מלא, צריך להחליף
- נזילה ממערכת אוסמוזה/תת-כיורית = סגור ברז כחול/כרום מתחת לכיור, סגור ברז על מיכל האחסון, ופתח ברז לשחרור לחץ
- נזילה ממיני בר = סגור ברז כניסה ונתק חשמל מיד
- זרימה חלשה במערכת אוסמוזה = בדוק אם מיכל האחסון מלא

טלפון לבירורים: 072-2358877 (במיוחד למקרים שאתה לא בטוח)`;
}
