/**
 * Verified guide map for Merital — strict mode.
 *
 * Each entry was verified against https://crm.merital.co.il/guides/ on 2026-04-13.
 * URLs are stable public pages on www.merital.co.il/page/...
 *
 * Rules for adding entries:
 *   1. The URL MUST be verified to exist on the public site
 *   2. Each entry's match patterns MUST be specific enough that confidence is real
 *   3. Never add an entry that is "approximately" right
 *   4. If a customer query doesn't match an entry, the handler returns null
 *      and the response is an honest "no guide found, want me to pass to Yaakov?"
 *
 * The handler uses these in priority order:
 *   1. message_patterns (highest specificity — direct phrase match)
 *   2. (topic, operation) tuple match
 *   3. topic-only match (only if there's a single guide for that topic)
 */

export type GuideTopic =
  | 'tami4'
  | 'mini_bar'
  | 'compact_mini_bar'
  | 'electra_bar'
  | 'spirit_bar'
  | 'ro_generic'
  | 'aquaphor_morion'
  | 'aquaphor_osmo_pro'
  | 'aquaphor_crystal'
  | 'aquaphor_faucet'
  | 'merital_undersink'
  | 'merital_2stage'
  | 'microfilter_m9'
  | 'microfilter_u1'
  | 'noga'
  | 'everpure'
  | 'amiad_sapir'
  | 'sapir_alpha'
  | 'scale_entry'
  | 'inline_filter';

export type GuideOperation =
  | 'install'
  | 'replace_filter'
  | 'replace_lamp'
  | 'replace_faucet'
  | 'replace_gasket'
  | 'troubleshoot'
  | 'error_codes'
  | 'maintain';

export type GuideEntry = {
  id: string;
  title_he: string;
  url: string;
  topic: GuideTopic;
  operation: GuideOperation;
  // Optional regex patterns for direct high-confidence matching against the
  // raw user message. If a pattern matches, the handler picks this entry
  // immediately, no other logic runs.
  message_patterns?: RegExp[];
};

export const GUIDES: GuideEntry[] = [
  // ── Tami4 ──────────────────────────────────────────────────────────────
  {
    id: 'tami4_install_self',
    title_he: 'התקנה עצמית של תמי 4',
    url: 'https://www.merital.co.il/page/התקנה_עצמית_של_תמי4',
    topic: 'tami4',
    operation: 'install',
    // Note: only matches when "תמי" is alone, not "תמי X" where X is a part name
    // (those go to the more specific replace_* / install_bypass entries).
    message_patterns: [/איך\s*מתקינים\s*תמי\s*4/i, /התקנ\S*\s*עצמית.*תמי/i],
  },
  {
    id: 'tami4_replace_filter',
    title_he: 'החלפת פילטר פנימי תואם בתמי 4',
    url: 'https://www.merital.co.il/page/החלפת_פילטר_פנימי_תואם_בתמי4',
    topic: 'tami4',
    operation: 'replace_filter',
    message_patterns: [
      /איך\s*מחליפים.*(?:פילטר|מסנן|סנן).*תמי/i,
      /החלפת?\s*(?:פילטר|מסנן|סנן).*תמי/i,
      /התקנת?\s*(?:פילטר|מסנן|סנן).*תמי/i,
    ],
  },
  {
    id: 'tami4_replace_lamp',
    title_he: 'החלפת נורת UV בתמי 4',
    url: 'https://www.merital.co.il/page/החלפת_נורה_בתמי4',
    topic: 'tami4',
    operation: 'replace_lamp',
    message_patterns: [/איך\s*מחליפים.*(?:מנור|נור)\S*.*תמי/i, /החלפת?\s*(?:מנור|נור)\S*.*תמי/i],
  },
  {
    id: 'tami4_install_bypass',
    title_he: 'התקנת פילטר חלופי לתמי 4 כולל מעקף',
    url: 'https://www.merital.co.il/page/התקנת_פילטר_חלופי_לתמי_4_כולל_מעקף_ופילטר',
    topic: 'tami4',
    operation: 'install',
    message_patterns: [/מעקף.*תמי/i, /תמי.*מעקף/i],
  },
  {
    id: 'tami4_undersink_filter_lamp',
    title_he: 'החלפת פילטר ונורה בתמי 4 מתחת לכיור',
    url: 'https://www.merital.co.il/page/החלפת_פילטר_ונורה_תמי4_מתחת_לכיור',
    topic: 'tami4',
    operation: 'replace_filter',
    message_patterns: [/תמי.*מתחת\s*לכיור/i],
  },
  {
    id: 'tami4_replace_faucet_family',
    title_he: 'החלפת פיה תמי 4 פמלי',
    url: 'https://www.merital.co.il/page/החלפת_פיה_תמי4_פמלי',
    topic: 'tami4',
    operation: 'replace_faucet',
    message_patterns: [/פיה.*תמי.*פמלי/i, /החלפת\s*ברז.*פמלי/i],
  },
  {
    id: 'tami4_replace_faucet_primo',
    title_he: 'החלפת פיה תמי 4 פרימו',
    url: 'https://www.merital.co.il/page/החלפה_פיה_תמי4_פרימו',
    topic: 'tami4',
    operation: 'replace_faucet',
    message_patterns: [/פיה.*תמי.*פרימו/i, /החלפת\s*ברז.*פרימו/i],
  },
  {
    id: 'tami4_troubleshoot',
    title_he: 'תקלות נפוצות בתמי 4 ופתרונות',
    url: 'https://www.merital.co.il/page/תקלות_נפוצות_בתמי_4_ופתרונות',
    topic: 'tami4',
    operation: 'troubleshoot',
  },
  {
    id: 'tami4_error_codes',
    title_he: 'קודי תקלה של תמי 4',
    url: 'https://www.merital.co.il/page/קודי_תקלה_של_תמי4',
    topic: 'tami4',
    operation: 'error_codes',
    message_patterns: [/קוד\s*(?:שגיאה|תקלה).*תמי/i, /תמי.*קוד/i],
  },

  // ── Mini bar ───────────────────────────────────────────────────────────
  {
    id: 'mini_bar_install',
    title_he: 'הוראות התקנת מיני בר מים',
    url: 'https://www.merital.co.il/page/הוראות_התקנת_מיני_בר_מים',
    topic: 'mini_bar',
    operation: 'install',
    message_patterns: [/איך\s*מתקינים.*מיני\s*בר/i, /התקנת?\s*מיני\s*בר/i],
  },
  {
    id: 'mini_bar_replace_filter',
    title_he: 'החלפת פילטר קו למיני בר',
    url: 'https://www.merital.co.il/page/החלפה_פילטר_קו_למיני_בר',
    topic: 'mini_bar',
    operation: 'replace_filter',
    message_patterns: [/החלפת?\s*(?:פילטר|מסנן).*מיני\s*בר/i],
  },
  {
    id: 'mini_bar_troubleshoot',
    title_he: 'פתרון בעיות ותקלות במיני בר',
    url: 'https://www.merital.co.il/page/פתרון_בעיות_ותקלות_למיני_בר',
    topic: 'mini_bar',
    operation: 'troubleshoot',
  },
  {
    id: 'compact_mini_bar_replace_filter',
    title_he: 'החלפת פילטר במיני בר קומפקט',
    url: 'https://www.merital.co.il/page/החלפת_פילטר_מיני_בר_קומפקט',
    topic: 'compact_mini_bar',
    operation: 'replace_filter',
    message_patterns: [/קומפקט.*(?:פילטר|מסנן)/i],
  },
  {
    id: 'compact_mini_bar_error_codes',
    title_he: 'קודי תקלה במיני בר קומפקט',
    url: 'https://www.merital.co.il/page/תקלות_במיני_בר_קומפקט_-_מיפוי_קוד_שגיאה',
    topic: 'compact_mini_bar',
    operation: 'error_codes',
  },
  {
    id: 'electra_bar_replace_filter',
    title_he: 'החלפת סנן באלקטרה בר ECP1000',
    url: 'https://www.merital.co.il/page/החלפת_סנן_בבר_מים_אלקטרה_בר_דגם_ECP1000',
    topic: 'electra_bar',
    operation: 'replace_filter',
    message_patterns: [/אלקטרה\s*בר/i, /ECP\s*\d+/i],
  },
  {
    id: 'spirit_bar_replace_filter',
    title_he: 'החלפת סט סננים ספיריט טאץ',
    url: 'https://www.merital.co.il/page/החלפת_סט_סננים_ספיריט_טאץ',
    topic: 'spirit_bar',
    operation: 'replace_filter',
    message_patterns: [/ספיריט\s*טאץ/i],
  },

  // ── RO / Aquaphor ──────────────────────────────────────────────────────
  {
    id: 'ro_install_generic',
    title_he: 'הוראות התקנה למערכת אוסמוזה הפוכה',
    url: 'https://www.merital.co.il/page/הוראות_התקנה_למערכת_אוסמוזה_הפוכה',
    topic: 'ro_generic',
    operation: 'install',
    message_patterns: [/איך\s*מתקינים.*אוסמוזה/i, /התקנת?\s*אוסמוזה/i],
  },
  {
    id: 'ro_replace_filter_generic',
    title_he: 'מדריך החלפת פילטרים למערכת אוסמוזה הפוכה',
    url: 'https://www.merital.co.il/page/מדריך_החלפת_פילטרים_למערכת_אוסמוזה_הפוכה',
    topic: 'ro_generic',
    operation: 'replace_filter',
    message_patterns: [/החלפת?\s*(?:פילטר|מסנן).*אוסמוזה/i],
  },
  {
    id: 'ro_troubleshoot_low_flow',
    title_he: 'זרם חלש באוסמוזה הפוכה',
    url: 'https://www.merital.co.il/page/זרם_חלש_אוסמוזה_הפוכה',
    topic: 'ro_generic',
    operation: 'troubleshoot',
    message_patterns: [/זרם\s*חלש.*אוסמוזה/i, /אוסמוזה.*זרם/i, /לחץ\s*נמוך.*אוסמוזה/i],
  },
  {
    id: 'aquaphor_morion_install',
    title_he: 'הוראות התקנת Aquaphor Morion RO-101S',
    url: 'https://www.merital.co.il/page/הוראות_התקנת_מערכת_Aquaphor_Morion_RO-101S',
    topic: 'aquaphor_morion',
    operation: 'install',
    message_patterns: [/Morion/i, /RO-?101/i],
  },
  {
    id: 'aquaphor_osmo_pro_replace_filter',
    title_he: 'תחזוקה והחלפת מסנני OSMO Pro',
    url: 'https://www.merital.co.il/page/תחזוקה__החלפת_מסנני_OSMO_Pro',
    topic: 'aquaphor_osmo_pro',
    operation: 'replace_filter',
    message_patterns: [/OSMO\s*Pro/i, /אוסמו\s*פרו/i],
  },
  {
    id: 'aquaphor_crystal_install',
    title_he: 'הוראות התקנה Aquaphor Crystal A',
    url: 'https://www.merital.co.il/page/הוראות_התקנה_Aquaphor_Crystal_A',
    topic: 'aquaphor_crystal',
    operation: 'install',
    message_patterns: [/Crystal\s*A/i],
  },
  {
    id: 'aquaphor_faucet_install',
    title_he: 'הוראות התקנה ותחזוקה לברז מטבח 3 מצבים Aquaphor',
    url: 'https://www.merital.co.il/page/הוראות_התקנה_ותחזוקה__ברז_מטבח_3_מצבים_Aquaphor',
    topic: 'aquaphor_faucet',
    operation: 'install',
    message_patterns: [/ברז.*Aquaphor/i, /Aquaphor.*ברז/i],
  },

  // ── Merital under-sink ─────────────────────────────────────────────────
  {
    id: 'merital_undersink_replace_filter',
    title_he: 'מדריך החלפת פילטרים למערכת מים תת-כיורית',
    url: 'https://www.merital.co.il/page/מדריך-החלפת-פילטרים-למערכת-מים-תת-כיורית',
    topic: 'merital_undersink',
    operation: 'replace_filter',
    message_patterns: [/החלפת?\s*(?:פילטר|מסנן).*תת.?כיור/i, /החלפת?\s*פילטר.*מריטל/i],
  },
  {
    id: 'merital_2stage_install',
    title_he: 'הוראות התקנת מערכת פילטרים דו שלבית',
    url: 'https://www.merital.co.il/page/הוראות_התקנת_מערכת_פילטרים_דו_שלבית',
    topic: 'merital_2stage',
    operation: 'install',
  },
  {
    id: 'undersink_troubleshoot',
    title_he: 'תקלות טיהור מים',
    url: 'https://www.merital.co.il/page/תקלות-טיהור-מים',
    topic: 'merital_undersink',
    operation: 'troubleshoot',
  },

  // ── MicroFilter M9 / U1 ────────────────────────────────────────────────
  {
    id: 'microfilter_m9_install',
    title_he: 'הוראות התקנה מערכת M9 מיקרופילטר',
    url: 'https://www.merital.co.il/page/הוראות_התקנה_מערכת_M9_מיקרופילטר',
    topic: 'microfilter_m9',
    operation: 'install',
    message_patterns: [/M9.*(?:התקנ|להתקין|מתקינ)/i, /(?:התקנ|להתקין|מתקינ).*M9/i],
  },
  {
    id: 'microfilter_m9_replace_filter',
    title_he: 'מדריך החלפת פילטרים למערכת מיקרופילטר M9',
    url: 'https://www.merital.co.il/page/מדריך_החלפת_פילטרים_למערכת_מיקרופילטר_Microfiler_M9',
    topic: 'microfilter_m9',
    operation: 'replace_filter',
    message_patterns: [/M9/i],
  },
  {
    id: 'microfilter_u1_replace_filter',
    title_he: 'מדריך החלפת פילטרים למערכת מיקרופילטר U1',
    url: 'https://www.merital.co.il/page/מדריך_החלפת_פילטרים_למערכת_מיקרופילטר_Microfiler_U1',
    topic: 'microfilter_u1',
    operation: 'replace_filter',
    message_patterns: [/U1/i],
  },

  // ── Other brands ───────────────────────────────────────────────────────
  {
    id: 'noga_replace_filter',
    title_he: 'מדריך החלפת פילטרים למערכת Noga Water',
    url: 'https://www.merital.co.il/page/מדריך_החלפת_פילטרים_למערכת_Noga_Water',
    topic: 'noga',
    operation: 'replace_filter',
    message_patterns: [/Noga/i, /נוגה/i],
  },
  {
    id: 'everpure_maintain',
    title_he: 'תחזוקה Everpure H-104',
    url: 'https://www.merital.co.il/page/תחזוקהEverpure_H-104',
    topic: 'everpure',
    operation: 'maintain',
    message_patterns: [/Everpure/i, /H-?104/i],
  },
  {
    id: 'amiad_replace_filter',
    title_he: 'החלפת פילטר עמיעד',
    url: 'https://www.merital.co.il/page/החלפה_עמיעד',
    topic: 'amiad_sapir',
    operation: 'replace_filter',
    message_patterns: [/עמיעד.*(?:פילטר|החלפה|מסנן)/i],
  },
  {
    id: 'amiad_replace_gasket',
    title_he: 'גומיה לפילטר עמיעד',
    url: 'https://www.merital.co.il/page/גומיה_לפילטר_עמיעד',
    topic: 'amiad_sapir',
    operation: 'replace_gasket',
    message_patterns: [/עמיעד.*(?:גומיה|דולפת|דולף|נזילה)/i, /(?:גומיה|O-?ring).*עמיעד/i],
  },
  {
    id: 'sapir_alpha_maintain',
    title_he: 'הוראות תחזוקה ספיר אלפא',
    url: 'https://www.merital.co.il/page/הוראות_תחזוקה_ספיר_אלפא',
    topic: 'sapir_alpha',
    operation: 'maintain',
    message_patterns: [/ספיר\s*אלפא/i, /Sapir\s*Alpha/i],
  },

  // ── Whole-house scale ──────────────────────────────────────────────────
  {
    id: 'scale_entry_replace_filter',
    title_he: 'החלפת פילטר אבנית בכניסה לבית',
    url: 'https://www.merital.co.il/page/החלפת_פילטר_אבנית_בכניסה_לבית',
    topic: 'scale_entry',
    operation: 'replace_filter',
    message_patterns: [/החלפת?\s*פילטר.*אבנית/i, /אבנית.*כניסה.*בית/i],
  },

  // ── Inline filter (generic, all brands) ────────────────────────────────
  {
    id: 'inline_filter_install',
    title_he: 'חיבור מסנן קו',
    url: 'https://www.merital.co.il/page/חיבור_מסנן_קו',
    topic: 'inline_filter',
    operation: 'install',
    message_patterns: [/(?:חיבור|התקנת?)\s*מסנן\s*קו/i],
  },
];
