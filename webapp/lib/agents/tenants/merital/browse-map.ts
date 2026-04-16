/**
 * Verified category page URLs for "show me your X" / browse intent.
 *
 * Each entry was verified to exist on https://www.merital.co.il.
 * URLs use /c/ prefix (the real category path, not /category/).
 *
 * Used by browse-handler.ts to emit a confident category link without LLM
 * hallucination. Add a new entry only when the URL is verified live.
 */

export type BrowseEntry = {
  id: string;
  title_he: string;       // short label for the response
  url: string;            // verified merital.co.il/c/... URL
  patterns: RegExp[];     // Hebrew patterns that should match this category
  follow_up: string;      // single short clarifying question
};

export const BROWSE_PAGES: BrowseEntry[] = [
  // NOTE: more specific entries MUST come before more general ones,
  // because lookupBrowse picks the FIRST match.
  {
    id: 'mini_bar_undersink',
    title_he: 'מיני ברים תת-כיוריים',
    url: 'https://www.merital.co.il/c/מיני_בר_תת_כיורי',
    patterns: [
      /מיני\s*בר.*(?:תת.?כיור|מתחת.?לכיור)/i,
      /(?:תת.?כיור|מתחת.?לכיור).*מיני\s*בר/i,
    ],
    follow_up: 'רוצה שאסביר מה ההבדלים בין הדגמים?',
  },
  {
    id: 'mini_bar',
    title_he: 'מיני ברים',
    url: 'https://www.merital.co.il/c/מיני_בר_מים',
    patterns: [
      /(?:תראה|הראה|מה\s*יש|איזה|אילו).*מיני\s*בר/i,
      /^מיני\s*בר(?:ים)?\s*\??\s*$/i,
      /רוצה\s*לראות.*מיני/i,
      /(?:יש\s*לכם|יש)\s*מיני\s*בר/i,
    ],
    follow_up: 'יש לך תקציב בראש? או מחפש משהו על השיש או מתחת לכיור?',
  },
  // Info/landing page — educational queries ("what is RO?", "tell me about RO")
  // Must come before ro_systems so "מה זה אוסמוזה" goes to the learning page,
  // not the raw product list.
  {
    id: 'ro_info',
    title_he: 'אוסמוזה הפוכה — מידע ומוצרים',
    url: 'https://www.merital.co.il/page/אוסמוזה_הפוכה',
    patterns: [
      /(?:מה\s*זה|ספר\s*לי\s*על|רוצה\s*לדעת\s*על|מה\s*היתרונות?\s*של)\s*אוסמוזה/i,
      /(?:מה\s*ההבדל|הבדל\s*בין).*אוסמוזה.*(?:סינון|פילטר)/i,
      /(?:מה\s*ההבדל|הבדל\s*בין).*(?:סינון|פילטר).*אוסמוזה/i,
    ],
    follow_up: 'רוצה שאמצא לך מערכת ספציפית?',
  },
  {
    id: 'ro_systems',
    title_he: 'מערכות אוסמוזה הפוכה',
    url: 'https://www.merital.co.il/c/אוסמוזה-הפוכה',
    patterns: [
      /(?:תראה|הראה|מה\s*יש|איזה).*אוסמוזה/i,
      /רוצה\s*לראות.*אוסמוזה/i,
      /(?:יש\s*לכם|יש)\s*אוסמוזה/i,
      /^אוסמוזה(?:\s*הפוכה)?\s*\??\s*$/i,
    ],
    follow_up: 'יש לך תקציב בראש?',
  },
  {
    id: 'undersink_filtration',
    title_he: 'מערכות סינון תת-כיוריות',
    url: 'https://www.merital.co.il/c/טיהור-מים',
    patterns: [
      /(?:תראה|הראה|מה\s*יש|איזה).*(?:סינון|טיהור)/i,
      /רוצה\s*לראות.*(?:סינון|טיהור)/i,
      /^(?:סינון|טיהור)\s*מים\s*\??\s*$/i,
      /איזה\s*(?:מערכות\s*)?(?:סינון|טיהור)\s*יש/i,
    ],
    follow_up: 'מחפש מערכת חדשה או חלפים?',
  },
  {
    id: 'rental_apartment',
    title_he: 'פתרונות לדירה שכורה',
    url: 'https://www.merital.co.il/c/טיהור_מים_לדירות_שכורות',
    patterns: [
      /(?:תראה|הראה|מה\s*יש).*(?:דירה\s*שכורה|לשוכרים)/i,
      /רוצה\s*לראות.*דירה\s*שכורה/i,
    ],
    follow_up: 'איכות מים גבוהה או הכי פשוט בלי שום התקנה?',
  },
  // Info/landing page for scale prevention — richer than the raw /c/ catalog.
  // Catches educational/overview queries; raw "do you have X?" goes to anti_scale below.
  {
    id: 'anti_scale_info',
    title_he: 'מניעת אבנית — מידע ומוצרים',
    url: 'https://www.merital.co.il/page/מניעת_אבנית',
    patterns: [
      /(?:מה\s*(?:ה)?פתרונות?|איזה\s*(?:ה)?פתרונות?|מה\s*(?:ה)?אופציות?)\s*(?:ל|נגד|של|ה)?\s*אבנית/i,
      /(?:ספר\s*לי|תסביר).*אבנית/i,
      /(?:מה\s*יש\s*לכם|מה\s*אפשר)\s*(?:ל|נגד|על)?\s*אבנית/i,
    ],
    follow_up: 'הפתרון תלוי — זה לכל הבית או למכשיר ספציפי?',
  },
  {
    id: 'anti_scale',
    title_he: 'פתרונות נגד אבנית',
    url: 'https://www.merital.co.il/c/מניעת-אבנית',
    patterns: [
      /(?:תראה|הראה|מה\s*יש|איזה).*אבנית/i,
      /רוצה\s*לראות.*אבנית/i,
      /(?:יש\s*לכם)\s*(?:משהו|מערכות)?\s*נגד\s*אבנית/i,
    ],
    follow_up: 'זה לכל הבית או למכשיר ספציפי?',
  },
  // Tami4 owner who hasn't done maintenance in a long time — needs replacement filters.
  // Must come BEFORE the generic tami4_filters entry (more specific match).
  {
    id: 'tami4_maintenance',
    title_he: 'פילטרים לתמי 4',
    url: 'https://www.merital.co.il/c/פילטר_לתמי_4',
    patterns: [
      /(?:תמי|טמי)\s*4.*(?:לא\s*(?:עשיתי|עושה|עשינו)\s*אחזקה|אחזקה.*(?:מזמן|הרבה\s*שנים|כבר\s*הרבה|לא))/i,
      /(?:לא\s*(?:עשיתי|עושה|עשינו)\s*אחזקה|אחזקה.*(?:מזמן|הרבה\s*שנים|כבר\s*הרבה)).*(?:תמי|טמי)\s*4/i,
    ],
    follow_up: 'יודע איזה דגם תמי 4 יש לך? (פרימו, פמילי, באבל...)',
  },
  {
    id: 'tami4_filters',
    title_he: 'פילטרים לתמי 4',
    url: 'https://www.merital.co.il/c/פילטר_לתמי_4',
    patterns: [
      /(?:תראה|הראה|מה\s*יש|איזה).*פילטר.*תמי\s*4/i,
      /(?:תראה|הראה|מה\s*יש).*תמי\s*4/i,
      /רוצה\s*לראות.*פילטרים?\s*לתמי/i,
    ],
    follow_up: 'יודע איזה דגם תמי 4 יש לך?',
  },
  {
    id: 'mini_bar_filters',
    title_he: 'מסננים למיני בר',
    url: 'https://www.merital.co.il/c/מסננים_למיני_בר',
    patterns: [
      /(?:תראה|הראה|מה\s*יש|איזה).*(?:מסנן|פילטר).*מיני\s*בר/i,
      /(?:מסננים|פילטרים).*מיני\s*בר/i,
    ],
    follow_up: 'איזה מיני בר יש לך?',
  },
  {
    id: 'combo_packages',
    title_he: 'פתרונות טיהור מלאים (קומבו)',
    url: 'https://www.merital.co.il/c/קומבו_-_פתרונות_טיהור_מלאים_לבית',
    patterns: [
      /(?:תראה|הראה|מה\s*יש).*קומבו/i,
      /חבילה\s*מלאה|פתרון\s*מלא|הכל\s*ביחד/i,
    ],
    follow_up: 'יש לך גם בעיית אבנית בבית?',
  },
  // ── Replacement filter finder ─────────────────────────────────────────
  // For customers who have an existing system and don't know which filter to order.
  {
    id: 'filter_finder',
    title_he: 'מציאת פילטר להחלפה',
    url: 'https://www.merital.co.il/page/מציאת פילטר מים להחלפה',
    patterns: [
      /לא\s*יודע\s*(?:איזה|איזו)\s*(?:פילטר|מסנן|סנן)/i,
      /(?:אין\s*לי\s*מושג|לא\s*בטוח)\s*(?:איזה|איזו|מה)\s*(?:פילטר|מסנן)/i,
      /(?:איך|אפשר)\s*(?:לדעת|למצוא)\s*(?:איזה|מה)\s*(?:פילטר|מסנן).*(?:מתאים|להחלפה)/i,
      /(?:צריך|רוצה)\s*(?:פילטר|מסנן)\s*(?:ל|למערכת)\s*(?:ישנה|שיש\s*לי|הקיימת)/i,
    ],
    follow_up: 'אם אתה יודע את שם המכשיר או היצרן, אני יכול לחפש ישירות.',
  },
  // ── Accessories and parts ─────────────────────────────────────────────
  {
    id: 'accessories',
    title_he: 'אביזרים וחלפים למטהרי מים ותמי4',
    url: 'https://www.merital.co.il/c/אביזרים_וחלפים_למטהרי_מים_ותמי4',
    patterns: [
      /(?:תראה|הראה|מה\s*יש|איזה)\s*(?:אביזרים|חלפים|חלקי\s*חילוף)\s*(?:ל|כלל)?/i,
      /(?:אביזרים|חלפים)\s*(?:למערכת|למטהר|לתמי|לאוסמוזה)/i,
      /(?:ברז\s*מיוחד|צינור\s*(?:6|8)\s*מ?מ|מחבר|מפצל|מקטין\s*לחץ)\s*(?:ל|עבור)/i,
    ],
    follow_up: 'לאיזה מכשיר או מערכת אתה צריך את האביזר?',
  },
  // ── General overview — broadest catch-all, must come last ──────────────
  {
    id: 'pure_water_overview',
    title_he: 'פתרונות טיהור מים',
    url: 'https://www.merital.co.il/page/pure-water',
    patterns: [
      /(?:מה|איזה|אילו)\s*(?:פתרונות?|מערכות?|אפשרויות?)\s*(?:יש\s*לכם|יש|קיימות?)/i,
      /(?:רוצה|מחפש)\s*(?:לטהר|לסנן)\s*מים\s*(?:לבית|בבית|לשתייה)/i,
      /(?:מה\s*יש\s*לכם|מה\s*אפשרויות?)\s*(?:ל)?(?:שתיית\s*)?מים\s*(?:נקיים|טהורים|טובים)/i,
    ],
    follow_up: 'מה הצורך העיקרי — טיהור שתייה, מניעת אבנית, או שניהם?',
  },
];
