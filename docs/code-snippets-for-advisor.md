# Code Snippets for Advisor
## All 6 requested — exact file paths, line ranges, full code

---

## Snippet 1 — Slot extractor system prompt

**File:** `webapp/lib/agents/core/decision/slot-extractor.ts`  
**Lines:** 64–144

```typescript
const SYSTEM_PROMPT = `Extract structured slots from an Israeli customer's water filtration shopping request.

USE CASES:
- drinking_water_filtration: cleaner/tastier drinking water (general)
- hot_cold_water_bar: hot/cold water bar (mini bar) — "מיני בר", "בר מים חם קר"
- whole_house_scale: scale prevention for pipes/boiler — "אבנית בבית", "כל הבית"
- appliance_scale: scale for specific appliance — washer, kettle
- ro_system: explicit reverse osmosis — "אוסמוזה"
- pitcher_portable: countertop pitcher, no install — "קנקן", "בלי התקנה"
- tami4_replacement: existing Tami4 needs filters — "יש לי תמי 4", "פילטרים לתמי"
- aquarium: for fish tank
- coffee_machine: filter for coffee machine
- unknown: unclear request

INSTALL CONSTRAINTS:
- renter_no_drill: rental apartment, can't drill counter — "דירה שכורה", "בלי לקדוח"
- no_installation: wants zero installation — "בלי התקנה כלל"
- under_sink_ok: standard under-sink is fine (default for most homes)
- countertop_only: wants on-counter (mini bar typically)
- whole_house_entry: install at water main / whole-house scope — "בכניסה לבית", "בכל הבית", "בכל הצנרת", "בכל הברזים" (when context is scale, not taste)
- no_constraint: not mentioned

BUDGET TIERS:
- budget: said cheap/simple/basic — "זול", "פשוט", "לא יקר"
- mid: said standard/balanced — "סטנדרטי", "רגיל"
- premium: said best/quality — "הכי טוב", "איכותי", "פרימיום"
- unspecified: not mentioned

CONFIDENCE:
- high: clear use case AND clear constraint (or default fits)
- medium: use case clear, constraint/budget unclear
- low: use case itself is ambiguous or multiple possible

DEFAULTING (important):
- If the customer mentions an install constraint (renter, no drill, no installation, under sink) but does NOT name the product type, default use_case to "drinking_water_filtration" with confidence=medium. Drinking water is the most common ask. Do NOT return "unknown" just because the product wasn't named.
- Only return use_case=unknown for genuinely unrelated or empty messages ("hi", "I have a question").
- "יש לי בעיה עם המים" / "מים לא טעימים" / "מים יותר טעימים" → drinking_water_filtration (high confidence).
- "בלי קידוח" / "דירה שכורה" alone → drinking_water_filtration + renter_no_drill (medium).
- "בלי התקנה" alone → pitcher_portable + no_installation (medium).
- CRITICAL: "זה בכל הברזים" / "בכל ברזי הבית" / "בכל הבית" in the context of TASTE or SMELL complaints → still drinking_water_filtration (not whole_house_scale). Scale is a minerals/buildup problem, NOT a taste/smell problem. If conversation history mentions chlorine taste, bad smell, or off-taste, always use drinking_water_filtration even if "כל הבית" is mentioned.
- whole_house_scale is ONLY for scale buildup in pipes/boiler/appliances ("אבנית בצנרת", "אבנית בדוד"), NOT for taste or smell issues.

BRAND-TO-USE-CASE MAPPING (apply when the customer mentions one of these by name):
- "Aquaphor Morion" / "Morion" / "RO-101S" → use_case=drinking_water_filtration, install_constraint=renter_no_drill (this is the renter-friendly RO with combined faucet, no drilling)
- "Aquaphor OSMO Pro" / "OSMO Pro" → use_case=ro_system, install_constraint=under_sink_ok
- "Aquaphor Crystal A" / "Crystal A" → use_case=drinking_water_filtration, install_constraint=under_sink_ok
- "ROP DOMO" / "ROP DOMO 500" → use_case=ro_system, install_constraint=under_sink_ok
- "MicroFilter M9" / "M9-F2" → use_case=drinking_water_filtration, install_constraint=under_sink_ok
- "MicroFilter U1" / "U1" → use_case=drinking_water_filtration, install_constraint=under_sink_ok
- "Avnitron" / "אבניתון" → use_case=whole_house_scale
- "Sapir Alpha" / "ספיר אלפא" → use_case=whole_house_scale, budget_tier=premium
- "KalyxX" / "Klearbar" / "Klearbar Panamera" → use_case=hot_cold_water_bar
- "Olympic" (mini bar) → use_case=hot_cold_water_bar
- "Aquaphor Provence" / קנקן Aquaphor → use_case=pitcher_portable, install_constraint=no_installation

For brand-name queries, set confidence=high — the brand anchors the use_case unambiguously.

HISTORY LABELING:
- History lines labeled "Customer:" = actual customer statements → extract constraints and preferences from these.
- History lines labeled "Bot (context only):" = what the bot said → do NOT treat these as customer confirmations.
  The bot may have asked clarifying questions ("?האם אתה שוכר דירה") or framed options — this does NOT mean the
  customer confirmed any constraint. Only extract constraints from "Customer:" lines.

TAMI4 SLOT EXTRACTION (when use_case = tami4_replacement):
You MUST also extract tami4_slot and tami4_family for any Tami4 message.

tami4_slot rules:
- "רק פילטר" / "רק מסנן" / "רק סנן" / "בלי מנורה" / "בלי UV" / "סנן פחם" → filter_only
- "סט מלא" / "סט עם מנורה" / "סט פילטר ומנורה" / "פילטר וגם מנורה" / "ערכה מלאה" → set_with_uv
- "סט שנתי" / "זוג מסננים" / "ערכה שנתית" / "סט לשנה" → annual_set
- "רק מנורה" / "רק מנורת UV" / "מנורה חדשה" → uv_lamp
- "החלפתי כבר את המנורה" / "החלפתי מנורה" → filter_only (lamp already done, only filter left)
- "החלפתי כבר את הפילטר" / "החלפתי מסנן" → uv_lamp (filter already done, only lamp left)
- "מעקף" → bypass
- "ברז" / "ברז דולף" / "ברז להחלפה" → faucet
- Generic Tami4 question without specifics → unspecified (will default to set_with_uv hero)

tami4_family rules (model variant):
- "פרימו" / "primo" → tami4_primo
- "פמלי" / "פמילי" / "family" → tami4_family
- "באבל" / "באבלבר" / "bubble" → tami4_bubblebar
- "אדג" / "edge" → tami4_edge
- "ישן" / "old" / no model named → tami4_generic

For NON-Tami4 messages: set tami4_slot=unspecified, tami4_family=tami4_generic.

Return ONLY the structured JSON.`;
```

---

## Snippet 2 — `applyHardOverrides()` function

**File:** `webapp/lib/agents/core/decision/slot-extractor.ts`  
**Lines:** 167–240

```typescript
// Brand-name → family_hint overrides. When the customer explicitly names a
// product by brand, the LLM sometimes maps it to use_case/constraint but
// leaves family_hint=null. The decision map uses family_hint to return the
// named product directly (via BRAND_SKU_MAP) rather than falling to a default.
// Applied BEFORE the Tami4 part overrides so both can coexist.
const BRAND_HINT_OVERRIDES: Array<[RegExp, string]> = [
  [/ROP\s*DOMO/i,                          'ROP DOMO'],
  [/OSMO\s*Pro/i,                          'OSMO Pro'],
  [/Morion/i,                              'Morion'],
  [/Aquaphor\s*Provence|קנקן\s*Aquaphor/i, 'Aquaphor Provence'],
  [/MicroFilter\s*M9|M9-F2/i,              'MicroFilter M9'],
  [/ספיר\s*אלפא|Sapir\s*Alpha/i,           'Sapir Alpha'],
  [/אבניתון\s*כפול/i,                       'אבניתון כפול'],
  [/KalyxX/i,                              'KalyxX'],
  [/(?:^|[\s,])Olympic(?:\s|,|$)/i,        'Olympic'],
  [/Klearbar\s*Panamera/i,                 'Klearbar Panamera'],
];

// Hard pre-overrides for inferences that the LLM gets wrong stochastically.
// These cover cases where misclassification is dangerous (recommending the
// part the customer JUST replaced). Applied AFTER the LLM call.
function applyHardOverrides(message: string, decision: DecisionInput): DecisionInput {
  // Brand-name lock: if the customer names a specific product, set family_hint
  // so the decision map can route to it directly (bypasses use_case lookup).
  if (!decision.family_hint) {
    for (const [re, hint] of BRAND_HINT_OVERRIDES) {
      if (re.test(message)) {
        decision = { ...decision, family_hint: hint };
        break;
      }
    }
  }

  // "הנורה מהבהבת" / "הנורה אדומה" = Tami4 filter indicator light blinking.
  // In everyday Hebrew "נורה" means both the UV lamp AND the indicator light.
  // When a blinking/red indicator is mentioned WITHOUT explicit "UV" or "מנורת",
  // the customer means the filter needs replacement — NOT that they want to buy a lamp.
  if (
    /(?:נורה|אור|אינדיקטור).*(?:מהבהב|אדומ)|(?:מהבהב|אדומ).*(?:נורה|אור)/i.test(message) &&
    !/(?:\bUV\b|מנורת|אולטרה\s*וולט)/i.test(message) &&
    decision.use_case === 'tami4_replacement'
  ) {
    return { ...decision, tami4_slot: 'filter_only', confidence: 'high', raw_reasoning: 'override: blinking/red indicator = filter replacement needed, not UV lamp purchase' };
  }

  // "החלפתי כבר את המנורה" → customer replaced the lamp, needs FILTER
  if (/החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)מנורה/i.test(message)) {
    return { ...decision, use_case: 'tami4_replacement', tami4_slot: 'filter_only', confidence: 'high', raw_reasoning: 'override: lamp already replaced → filter_only' };
  }
  // "החלפתי כבר את הפילטר" → customer replaced the filter, needs LAMP
  // Exception: if the complaint is taste/smell AFTER filter replacement, this is
  // troubleshooting — not a lamp purchase. isTami4TasteAfterFilter in
  // product-new-handler handles that path. Skip this override in that case.
  if (
    /החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)(?:פילטר|מסנן|סנן)/i.test(message) &&
    !/(?:(?:ה?)טעם[^.!?\n]{0,20}(?:לא|גרוע|רע|לוואי|מוזר)|(?:לא|גרוע|רע|מוזר)[^.!?\n]{0,20}(?:ה?)טעם|(?:לא\s+)טעימ|ריח\s*(?:רע|כלור|ביצים|טחב)|מים\s*(?:[^.!?\n]{0,15})?(?:לא\s*)(?:טוב|נעימ)|עדיין.*(?:טעם|ריח))/i.test(message)
  ) {
    return { ...decision, use_case: 'tami4_replacement', tami4_slot: 'uv_lamp', confidence: 'high', raw_reasoning: 'override: filter already replaced → uv_lamp' };
  }

  // "אבנית" corrections — LLM sometimes misclassifies scale questions.
  if (
    /אבנית/i.test(message) &&
    !/(?:טעם\s*(?:רע|לוואי|מוזר)|ריח\s*(?:רע|כלור|ביצים|טחב)|מה\s*זה\s*אבנית)/i.test(message)
  ) {
    const wholeHouse = /בכל\s*ה?בית|בצנרת|בדוד(?!\s*שמש)|בכל\s*מקום|כניסה\s*לבית|בצינורות/i.test(message);
    const appliance  = /בקנקן|בכלים|בקומקום|במדיח|במכונה|במקלחת|בדוד\s*שמש/i.test(message);

    if (decision.use_case === 'drinking_water_filtration') {
      if (wholeHouse) {
        return { ...decision, use_case: 'whole_house_scale', confidence: 'high', raw_reasoning: 'override: explicit אבנית without taste/smell + whole-house scope → whole_house_scale' };
      }
      if (appliance) {
        return { ...decision, use_case: 'appliance_scale', confidence: 'high', raw_reasoning: 'override: explicit אבנית without taste/smell + appliance scope → appliance_scale' };
      }
    }

    if (decision.use_case === 'whole_house_scale') {
      if (appliance && !wholeHouse) {
        return { ...decision, use_case: 'appliance_scale', confidence: 'high', raw_reasoning: 'override: whole_house_scale but only appliance keywords → appliance_scale' };
      }
      if (wholeHouse) {
        return { ...decision, install_constraint: 'whole_house_entry', confidence: 'high', raw_reasoning: 'override: whole_house_scale + explicit whole-house keywords → whole_house_entry, high confidence' };
      }
    }
  }

  return decision;
}
```

---

## Snippet 3 — Intent classifier fast-path (`quickClassify`)

**File:** `webapp/lib/agents/core/intent-classifier.ts`  
**Lines:** 70–258

```typescript
// Topic-switch markers — if the customer mentions one of these, they're
// pivoting to a fresh category and the lane should be cleared.
const TOPIC_SWITCH = /אבנית|אוסמוזה|מיני\s*בר|RO\b|מערכת\s*חדשה|פילטר.*חדש|מים\s*נגד|דירה\s*שכורה|בלי\s*קידוח/i;

// Fast rule-based pre-filter — catches obvious cases without an LLM call.
function quickClassify(message: string, history: ConversationTurn[]): Intent | null {
  const m = message.trim();

  // Greetings / very short
  if (/^(?:שלום|היי|הי|אהלן|בוקר טוב|ערב טוב|תודה|thanks|hi|hello)[!?.\s]*$/i.test(m)) return 'greeting';

  // Explicit human request
  if (/(?:^|[\s,.!?])(?:נציג|בן\s*אדם|אדם\s*אמיתי|מישהו\s*אמיתי)(?:$|[\s,.!?])/i.test(m)) return 'escalation';
  if (/\b(?:real person|human|talk to (?:a )?person)\b/i.test(m)) return 'escalation';
  if (/לדבר\s*עם\s*(?:נציג|אדם)|אפשר\s*נציג|תעביר\s*לנציג|מבקש\s*נציג/i.test(m)) return 'escalation';

  // Order/tracking
  if (/מעקב\s*הזמנה|סטטוס\s*הזמנה|איפה\s*ה(?:חבילה|הזמנה)|הזמנה\s*שלי|tracking/i.test(m)) return 'order';

  // Policy / store-info keywords
  if (/אחריות|מדיניות|החזר\s*כספ|שעות\s*פתיחה|איך\s*ליצור\s*קשר/i.test(m)) return 'policy';

  // Shipping / delivery / self-pickup questions
  if (/משלוח|משלוחים|שילוח|אספקה|נקודת\s*איסוף|איסוף\s*עצמי|UPS|לוקר|שליח/i.test(m)) return 'policy';

  // Technician pricing or installation cost questions
  if (/טכנאי|מתקין|התקנה|להתקין|עלות\s*התקנ|כמה.*התקנ|מחיר.*התקנ|צריך.*(?:טכנאי|מתקין)|(?:טכנאי|מתקין).*(?:ל|לה|את)/i.test(m)) {
    if (!/(?:עצמית|מדריך|איך\s*מתקינים|בלי\s*התקנה|ללא\s*התקנה)/i.test(m)) return 'policy';
  }

  // Maintenance / lifecycle questions
  if (/כל\s*כמה\s*זמן|מתי\s*(?:צריך\s*)?להחליף|כמה\s*זמן.*(?:מחזיק|פילטר|מסנן|ממברנה)|תקופת\s*חיים|אורך\s*חיים/i.test(m)) return 'policy';

  // Symptom-based troubleshooting
  if (/מים\s*(?:עכורים|מעוננים|חלביים)/i.test(m)) return 'policy';
  if (/ריח\s*(?:רע|כלור|ביצים|דגים|טחב)/i.test(m)) return 'policy';
  if (/טעם\s*(?:רע|לוואי|מוזר|מתכת)/i.test(m)) return 'policy';
  if (/לחץ\s*נמוך|זרם\s*חלש|מים\s*חלשים/i.test(m)) return 'policy';
  if (/(?:דולף|דולפת|נזילה|טפטוף)/i.test(m)) return 'policy';
  if (/אבנית\s*(?:בכלים|בקומקום|בדוד|בכוסות|במכונה)/i.test(m)) {
    if (/מה\s*אפשר|מה\s*עושים|מה\s*לעשות|איזה\s*פתרון|מה\s*מומלץ|מה\s*ממליצ|מה\s*לקנות/i.test(m)) return 'product_new';
    return 'policy';
  }

  // Conceptual / "what is X"
  if (/מה\s*זה\s*(?:אוסמוזה|RO|ריכוך|אבנית|UV|מינרליזטור)/i.test(m)) return 'policy';
  if (/מה\s*ההבדל\s*בין\s*(?:ריכוך|אבנית|אוסמוזה|סינון)/i.test(m)) return 'policy';
  if (/(?:איך\s*עובד|מה\s*עושה).*(?:אוסמוזה|RO|מערכת)/i.test(m)) return 'policy';

  // Tami4 model comparison — BEFORE brand_name → product_new rule
  if (/מה\s*ה?הבדל.*(?:פרימו|פמלי|פמילי|באבל|אדג|edge)/i.test(m)) return 'policy';
  if (/(?:פרימו|פמלי|פמילי|באבל|אדג).*(?:לבין|לעומת|מול)/i.test(m)) return 'policy';

  // Tami4 error codes
  if (/(?:קוד\s*)?שגיאה\s*\d+.*(?:תמי|טמי)/i.test(m)) return 'policy';
  if (/(?:תמי|טמי).*(?:קוד\s*\d|שגיאה\s*\d)/i.test(m)) return 'policy';
  if (/קוד\s*(?:שגיאה|תקלה).*(?:תמי|טמי)/i.test(m)) return 'policy';

  // Guide / how-to cues — BEFORE Tami4 product_new check
  if (/(?:יש\s*)?מדריך|וידאו|איך\s*מחליפים|איך\s*מתקינים|הסבר\s*על\s*ה?התקנה/i.test(m)) return 'guide';
  if (/כמה\s*שלבים\s*(?:יש|זה)|קשה\s*(?:להתקין|להחליף|לעשות)|מסובך\s*(?:להתקין|להחליף)/i.test(m)) return 'guide';
  if (/(?:אפשר|יכול|אוכל)\s*(?:לעשות|להתקין|להחליף)\s*(?:את\s*זה\s*)?לבד/i.test(m)) return 'guide';
  if (/(?:לעשות|להתקין|להחליף)\s*(?:את\s*זה\s*)?(?:לבד|בעצמי)(?:\?|$)/i.test(m)) return 'guide';
  if (previousBotHadGuideOnlyResponse(history) && /אותו\s*דבר|אותה\s*(?:פעולה|הוראה|דרך)/i.test(m)) return 'guide';
  if (previousBotHadGuideOnlyResponse(history) && /כמה\s*זמן|קשה|מסובך|שלבים|לבד|בעצמי|צריך.*טכנאי/i.test(m)) return 'guide';

  // Generic "מה ההבדל בין הדגמים?" without Tami4 context → let LLM classify
  if (/מה\s*ה?הבדל\s*(?:בין\s*)?ה?דגמ|איזה\s*דגם\s*(?:כדאי|עדיף|מומלץ)/i.test(m)) {
    const hasTami4Ctx = /(?:תמי|טמי)\s*4/i.test(m) ||
      history.some(t => /(?:תמי|טמי)\s*4/i.test(t.content));
    if (!hasTami4Ctx) return null;
    return 'policy';
  }

  // Comparison questions mentioning brand names — BEFORE brand_name → product_new
  if (/מה\s*ה?הבדל\s*בין(?:יהם)?|למה\s*אחד.*יקר|מה\s*ה?הבדל\s*ב?מחיר/i.test(m)) {
    if (/מה\s*ה?הבדל\s*בין\s*(?:זה|זאת|זו)\s/i.test(m)) return null;
    return 'policy';
  }

  // Brand-name queries — BEFORE browse
  if (/Aquaphor|אקוופור|Morion|Crystal\s*A|OSMO\s*Pro|ROP\s*DOMO|Sapir|ספיר\s*אלפא|Avnitron|אבניתון|KalyxX|Noga|Brita|MicroFilter/i.test(m)) {
    return 'product_new';
  }

  // Buying intent + specific product category
  if (/(?:אני\s*)?(?:רוצה|מחפש|צריך(?:\s*ה)?|מחפשים|רוצים)\s+(?:מיני\s*בר|בר\s*מים|קנקן|מסנן|אוסמוזה|מערכת\s*טיהור|מערכת\s*סינון|פתרון.*מים)/i.test(m)) {
    return 'product_new';
  }

  // Store-info / location questions — BEFORE browse
  if (/(?:סניף|חנות\s*פיזית|חנות\s*ב|מיקום\s*(?:שלכם|החנות))\s*(?:ב|בחיפה|בתל|בירוש|בנתניה|ברמת|בבאר|בנת|\?)/i.test(m)) return 'policy';
  if (/(?:יש\s*לכם|אתם\s*נמצאים|אפשר\s*להגיע)\s*(?:סניף|חנות|משרד)/i.test(m)) return 'policy';
  // Payment method questions
  if (/(?:אפשר|ניתן)\s*לשלם\s*(?:ב|עם|עם\s*ה|דרך)/i.test(m)) return 'policy';
  if (/אמצעי\s*תשלום|שיטות?\s*תשלום/i.test(m)) return 'policy';

  // Browse / "show me your X" cues — BEFORE Tami4 product_new check
  if (/(?:תראה|הראה|רוצה\s*לראות|מה\s*יש\s*לכם|איזה.*יש|אילו.*יש)/i.test(m)) return 'browse';
  if (/^(?:יש\s*לכם|מה\s*יש)/i.test(m)) return 'browse';

  // Order verbs + active product → product_followup (BEFORE Tami4 / product_new)
  const ORDER_VERBS = /^(?:תזמין|הזמן|אני\s*רוצה\s*את|תן\s*לי\s*את|תשלח\s*לי\s*את)/i;
  if (previousBotHadActiveResponse(history) && ORDER_VERBS.test(m)) {
    return 'product_followup';
  }

  // Known brand-name mentions (second pass — catches Aquaphor/Morion/Crystal/OSMO)
  if (/Aquaphor|אקוופור|Morion|Crystal\s*A|OSMO\s*Pro/i.test(m)) return 'product_new';

  // Tami4 + explicit model uncertainty → policy
  if (/(?:תמי|טמי).*(?:לא\s*יודע|לא\s*בטוח|איזה\s*דגם|מה\s*ה?דגם|איך\s*יודע|איך\s*בודק|אין\s*לי\s*מדבקה)/i.test(m)) return 'policy';
  if (/(?:לא\s*יודע|לא\s*בטוח|איזה\s*דגם|מה\s*ה?דגם|איך\s*יודע).*(?:תמי|טמי)/i.test(m)) return 'policy';

  // Tami4 model standalone answer
  if (/^(?:(?:יש\s*לי|יש\s*לנו|הדגם\s*(?:שלי|שלנו)?|אני\s*עם|זה)\s+)?(?:פרימו|primo|פמלי|פמילי|family|באבל|bubble|באבלבר|bubblebar|אדג[׳']?|edge|בייסיק|basic)\s*\??$/i.test(m.trim())) return 'product_new';

  // Tami4 replacement cues
  if (/תמי\s*4|תמי4|טמי\s*4|טמי4|tami\s*?4/i.test(m)) return 'product_new';
  if (/סט\s*שנתי|מנורת?\s*UV|סנן\s*פחם/i.test(m)) return 'product_new';
  if (/החלפתי.*(?:מנורה|פילטר|מסנן|סנן)/i.test(m)) return 'product_new';
  if (/(?:רק|בלי)\s*(?:מנורה|פילטר|מסנן|סנן|UV)/i.test(m)) return 'product_new';

  // Price-comparison (second pass — catches cases that survived the earlier brand check)
  if (/מה\s*ה?הבדל\s*בין(?:יהם)?|למה\s*אחד.*יקר|מה\s*ה?הבדל\s*ב?מחיר/i.test(m)) {
    if (/מה\s*ה?הבדל\s*בין\s*(?:זה|זאת|זו)\s/i.test(m)) { /* fall through */ }
    else return 'policy';
  }

  // CONTEXT-AWARE TIEBREAKER (last rule before LLM fallback)
  if (
    previousBotHadActiveResponse(history) &&
    !previousBotHadGuideOnlyResponse(history) &&
    m.length < 60 &&
    !TOPIC_SWITCH.test(m)
  ) {
    return 'product_followup';
  }

  return null;  // → LLM fallback
}
```

---

## Snippet 4 — Affirm detection

**File:** `webapp/lib/agents/core/handlers/product-followup-handler.ts`  
**Lines:** 76–130

```typescript
// Affirm / buying intent / "I'll take it" — customer is committing to the
// active product. Must NOT re-open search or recommend something else.
// Covers both short affirmations and explicit "I'll take this" phrasing.
// "מתאים" / "זה מתאים" are affirmations ONLY when they stand alone or are
// followed by לי/לנו (and optional punctuation). "זה מתאים לדירה שכורה?" is
// a suitability question — it must NOT fire the affirm pattern.
// The lookahead (?=\s*(?:לי|לנו)?\s*[?!.]?\s*$) enforces this boundary.
//
// REMOVED from this set: "אני צריך" (too often a troubleshooting question),
// "מה עוד / מה נשאר / מה להחליף" (questions, not confirmations),
// "אז מה" (too broad — appears in troubleshooting follow-ups).
const AFFIRM = /^(?:כן|אוקיי|אוקי|ok|אישור|בטח|בסדר|סבבה|תן\s*לי|אני\s*רוצה|מתאים(?=\s*(?:לי|לנו)?\s*[?!.]?\s*$)|זה\s*מתאים(?=\s*(?:לי|לנו)?\s*[?!.]?\s*$)|זה\s*טוב|זה\s*מצוין|מושלם|תזמין|נשמע\s*טוב|אם\s*זה\s*מדויק)|(?:אני\s*לוקח|לוקח\s*(?:את\s*זה|אותו)|נלך\s*על\s*זה|יאללה(?:\s*נלך|\s*תשלח|\s*קח)?|קח\s*לי|זה\s*טוב\s*לי|אחלה\s*(?:תשלח|קח|לוקח)|טוב\s*(?:לקחתי|אני\s*לוקח))/i;

// Guard: do NOT treat a message as a purchase affirmation when it contains
// question signals. Troubleshooting questions ("מה צריך לבדוק?", "איך מחליפים?")
// must NOT fire the affirm→checkout path even if the message starts with an
// affirmative-looking word.
const AFFIRM_QUESTION_GUARD = /\?|(?:^|\s)(?:איך|למה)\b|\bלבדוק\b|(?:^|\s)מה\s+(?:צריך|אפשר|קורה|הבעיה|הסיבה)|\bצריך\s+(?:לבדוק|לשנות|לנקות|לתקן|להחליף)/i;

// Product redirect — customer affirms BUT names a DIFFERENT product type
// than what's currently active. Fall through to product_new.
export const AFFIRM_PRODUCT_REDIRECT = /סט\s*ה?שנתי|ערכה\s*ה?שנתית|סט\s*עם\s*מנורה|סט\s*פילטר\s*ומנורה|ערכה\s*מלאה|מנורה\s*חדשה|רק\s*מנורה|סט\s*מלא/i;

function matchPattern(message: string): 'link' | 'price' | 'stock' | 'budget_down' | 'budget_up' | 'affirm' | 'elaborate' | 'alternatives' | null {
  if (LINK_REQUEST.test(message)) return 'link';
  if (PRICE_ASK.test(message)) return 'price';
  if (STOCK_CHECK.test(message)) return 'stock';
  if (BUDGET_DOWN.test(message)) return 'budget_down';
  if (BUDGET_UP.test(message)) return 'budget_up';
  if (AFFIRM.test(message.trim()) && !AFFIRM_QUESTION_GUARD.test(message)) {
    // If the affirmation names a specific different product, don't re-send
    // the active product — let product_new handle the redirect.
    if (AFFIRM_PRODUCT_REDIRECT.test(message)) return null;
    return 'affirm';
  }
  if (ELABORATE.test(message)) return 'elaborate';
  if (ALTERNATIVES.test(message)) return 'alternatives';
  return null;
}
```

**Affirm action handler (lines 299–306):**
```typescript
  if (pattern === 'link' || pattern === 'affirm') {
    const url = productUrl(product, params.config.domain);
    if (!url) return null;
    const text = pattern === 'affirm'
      ? `מעולה! הנה הקישור להזמנה:\n${url}`
      : `${product.title}\n${url}`;
    steps.push({ kind: 'final_text', text });
    return buildResult(text, steps, started, [product.sku]);
  }
```

---

## Snippet 5 — `isTami4TasteAfterFilter` function

**File:** `webapp/lib/agents/core/handlers/product-new-handler.ts`  
**Lines:** 90–112

```typescript
// ── Tami4 taste-after-filter detection ─────────────────────────────────────
// Customer says they already replaced the Tami4 filter but still has taste/smell
// issues. This is NOT a "buy UV lamp" situation — it needs troubleshooting guidance.
// Hard override: route to policy handler (troubleshooting_taste) instead of
// recommending another part.

const FILTER_REPLACED_RE = /החלפתי\s+(?:כבר\s+)?(?:את\s+)?(?:ה?)(?:פילטר|מסנן|סנן)/i;
// Matches taste/smell complaint in any natural phrasing, including when
// "עדיין" or "של המים" appears between "טעם" and "לא טוב".
// Window pattern: "טעם" then up to 20 chars then a negative marker, OR reversed.
const TASTE_SMELL_RE = /(?:(?:ה?)טעם[^.!?\n]{0,20}(?:לא|גרוע|רע|לוואי|מוזר)|(?:לא|גרוע|רע|מוזר)[^.!?\n]{0,20}(?:ה?)טעם|(?:לא\s+)טעימ|ריח\s*(?:רע|כלור|ביצים|טחב)|מים\s*(?:[^.!?\n]{0,15})?(?:לא\s*)(?:טוב|נעימ)|עדיין.*(?:טעם|ריח))/i;
const TAMI4_RE = /תמי\s*4|תמי4/i;
const BLINKING_LIGHT_RE = /(?:נורה|אור|אינדיקטור).*(?:מהבהב|אדומ)|(?:מהבהב|אדומ).*(?:נורה|אור)/i;

export function isTami4TasteAfterFilter(message: string, history: ConversationTurn[]): boolean {
  const recentText = [message, ...history.slice(-4).map(t => t.content)].join(' ');
  if (!FILTER_REPLACED_RE.test(recentText)) return false;
  if (!TASTE_SMELL_RE.test(recentText)) return false;
  if (!TAMI4_RE.test(recentText)) return false;
  // Blinking-light override takes precedence — that's a separate deterministic path
  if (BLINKING_LIGHT_RE.test(message)) return false;
  return true;
}
```

**Where it's called (lines 208–230):**
```typescript
  // ── Tami4 taste-after-filter override ──────────────────────────────────────
  if (isTami4TasteAfterFilter(params.message, params.history)) {
    console.log('[product-new] tami4-taste-after-filter → policy troubleshooting');
    const policyResult = await runPolicyHandler({
      message: params.message,
      history: params.history,
      config: params.config,
      chatId: params.chatId,
      customerName: params.customerName,
    });
    const tasteDecision: DecisionInput = {
      use_case: 'unknown', install_constraint: 'no_constraint',
      budget_tier: 'unspecified', family_hint: null, tami4_slot: 'unspecified',
      tami4_family: 'tami4_generic', confidence: 'low',
      raw_reasoning: 'taste-after-filter: redirected to policy troubleshooting',
    };
    const tasteRec: ProductRecommendation = { action: 'fallback', reasoning: 'taste-after-filter override' };
    steps.push({ kind: 'final_text', text: policyResult.text });
    return buildResult(policyResult.text, steps, started, false, tasteDecision, tasteRec, []);
  }
```

**Known gap:** `FILTER_REPLACED_RE` only matches verb form `"החלפתי פילטר"`. Noun form `"שינוי פילטר"` / `"החלפה של הפילטר"` / `"אחרי החלפת הפילטר"` does not match. Also: the function checks all signals against `recentText` (message + last 4 turns) but the call site at line 212 only passes `params.message` and `params.history` — so it does search history, but the check fires at the `product_new` handler level, meaning the function never runs if the intent classifier routes elsewhere first.

---

## Snippet 6 — `active_context` write-back to Supabase

**File:** `webapp/lib/conversation/state.ts`  
**Lines:** 68–218 (full `saveConversationTurn` function)

```typescript
// Persist a completed turn: append user message + bot reply to history, log to messages table,
// log escalation if applicable, update active_context with any changes.
// Called once per router.route() invocation.
export async function saveConversationTurn(
  ctx: ConversationContext,
  userMessage: string,
  result: CapabilityResult
): Promise<void> {
  const supabase = createServiceClient();

  const newHistory: ConversationTurn[] = [
    ...ctx.history,
    { role: 'user', content: userMessage },
  ];

  let assistantText: string | null = null;
  if (result.action === 'answer' || result.action === 'clarify' || result.action === 'escalate') {
    assistantText = result.text;
    newHistory.push({ role: 'assistant', content: assistantText });
  }

  const trimmedHistory = newHistory.slice(-HISTORY_LIMIT);  // HISTORY_LIMIT = 20 turns

  // Update active_context based on the turn's shape.
  let updatedContext = { ...ctx.active_context };

  if (result.action === 'answer' && result.products.length > 0) {
    const prevLinked = Array.isArray(updatedContext.linked_product_skus)
      ? (updatedContext.linked_product_skus as string[])
      : [];
    const newSkus = result.products.map((p) => p.sku);
    const mergedLinked = Array.from(new Set([...prevLinked, ...newSkus]));

    updatedContext = {
      ...updatedContext,
      active_product_sku: result.products[0].sku,
      linked_product_skus: mergedLinked,
      last_retrieval_count: result.products.length,
    };
  } else if (result.action === 'answer' && result.provisionalActiveProductSku) {
    updatedContext = {
      ...updatedContext,
      active_product_sku: result.provisionalActiveProductSku,
    };
  }
  // For answer-without-products, clarify, or escalate — leave active_context untouched.

  // Persist conversation lane metadata from productQA handler result
  if (result.action !== 'silent' && result.metadata) {
    if (result.metadata.active_family_id !== undefined) {
      updatedContext.active_family_id = result.metadata.active_family_id;
    }
    if (result.metadata.active_slot !== undefined) {
      updatedContext.active_slot = result.metadata.active_slot;
    }
    // Persist use_case so budget follow-ups stay in the same lane
    const dec = result.metadata.decision as { use_case?: string } | undefined;
    if (dec?.use_case && dec.use_case !== 'unknown') {
      updatedContext.active_use_case = dec.use_case;
    }
    // Persist guide_id for guide confirmation follow-ups
    if (result.metadata.guide_id) {
      updatedContext.active_guide_id = result.metadata.guide_id;
    }
  }

  // ← THIS IS WHERE confirmed_install_constraint would be written.
  // Pattern: if result.metadata.confirmed_install_constraint is set by the
  // product_new handler, write it here:
  //   if (result.metadata?.confirmed_install_constraint) {
  //     updatedContext.confirmed_install_constraint = result.metadata.confirmed_install_constraint;
  //   }

  const now = new Date();
  const escalated_at_str =
    result.action === 'escalate'
      ? now.toISOString()
      : ctx.escalated_at?.toISOString() ?? null;

  // Single upsert — the entire active_context is written as one JSON blob
  const { data: upserted, error: upsertErr } = await supabase
    .from(TABLES.conversations)
    .upsert(
      {
        chat_id: ctx.chat_id,
        channel: ctx.channel,
        customer_phone: ctx.customer_phone,
        customer_name: ctx.customer_name,
        history: trimmedHistory,
        active_context: updatedContext,   // ← whole object replaced each turn
        escalated_at: escalated_at_str,
        bot_silent_until: ctx.bot_silent_until?.toISOString() ?? null,
      },
      { onConflict: 'chat_id' }
    )
    .select('id')
    .single();

  if (upsertErr || !upserted) {
    throw new Error(`Failed to upsert conversation: ${upsertErr?.message ?? 'no row returned'}`);
  }

  // ... message logging and escalation logging follow (omitted for brevity)
}
```

**Key facts for the fix:**
- `active_context` is a flat `Record<string, unknown>` JSONB column. Adding a new key (e.g. `confirmed_install_constraint`) requires no schema migration — just write it.
- The upsert at line ~160 replaces the entire `active_context` object each turn. Any new key added to `updatedContext` before the upsert call will be persisted automatically.
- The `result.metadata` object is the handoff point from handlers → state. Handlers already write `decision`, `active_family_id`, `active_slot`, `guide_id` through this path. `confirmed_install_constraint` would use the same pattern.
- `ctx.active_context` (the read side) is available at the top of every handler call as `params.activeContext`. So reading `confirmed_install_constraint` back on the next turn is also zero extra work.
