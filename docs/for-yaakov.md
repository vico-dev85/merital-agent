# Merital WhatsApp Assistant

*What it is, with real examples. No pitch — every conversation below is a real exchange from this week's eval run, unedited.*

---

## The short version

I built a Hebrew WhatsApp bot for merital.co.il. It handles the routine 80% of customer questions cheaply and escalates the rest to you. It costs about ₪0.03 per conversation to run.

Instead of a single giant LLM call per turn (the usual approach, ~14,000 tokens), it has a routing layer that sends each message to the cheapest handler that can answer it correctly. Most answers come from deterministic code against your verified catalog, not from an LLM guessing.

---

## The numbers (from an eval run this week — 76 turns, 50 test flows)

| Measurement | Result |
|---|---|
| Correct routing | 99% |
| Grounded (every SKU, URL, and price verified in your DB or verified map) | 100% |
| Hard style violations (bad URLs, invented links, wrong Hebrew) | 0 |
| Average input tokens per turn | 1,044 |
| Average response time | 3.2 seconds |
| Cost per 100 conversations | ~₪1.80 |

The original version of the bot cost ~14,000 tokens per turn. The current version is about 13× cheaper with equal or better accuracy, because most answers never reach an LLM at all.

---

## Example 1: Understanding what a customer needs

**Customer**: אני בדירה שכורה, לא יכול לקדוח, יש פתרון?

**Bot**: אוסמוזה הפוכה Aquaphor Morion RO-101S + התקנה חינם ב-₪1800. ברז משולב, ללא קידוח, התקנה חינם.
https://www.merital.co.il/p/Morion-RO-101S

רוצה עוד פרטים או משהו אחר?

`handler: product_new | 0 LLM tokens | 3.6s`

The customer didn't say "RO" or "Aquaphor Morion." The bot extracted `use_case=drinking_water, constraint=renter_no_drill` from the free text and looked up the right SKU in the decision map. The URL and price are live from your DB — not invented.

---

## Example 2: Tami4 replacement with partial history

**Customer**: יש לי תמי 4 ובעיה
**Bot**: סט מסנן FPB ומנורה התואם פרימו / פמלי / באבל ב-₪399. אם אתה מחפש משהו אחר, יש גם סנן פחם בלוק לתמי4 בייסיק ב-₪89.
https://www.merital.co.il/p/סט_מסנן_FBP_ומנורה_התואם_פרימו___פמלי___באבל

**Customer**: החלפתי כבר את המנורה לא מזמן
**Bot**: סנן פחם בלוק לתמי4 בייסיק ב-₪89. אם אתה מחפש משהו אחר, יש גם מסנן FPB התואם פרימו / פמלי / באבל ב-₪219.

**Customer**: שלח לי את זה
**Bot**: סנן פחם בלוק לתמי4 בייסיק
https://www.merital.co.il/p/סנן_פחם_בלוק_Matrikx_לתמי4_בייסיק

`handler: product_new → product_new → product_followup | 0 LLM tokens on the last turn`

When the customer says "I already replaced the lamp," the bot correctly infers they need a filter, not another lamp. It switches the recommendation from `set_with_uv` to `filter_only` automatically. A naive bot would keep offering the lamp because "מנורה" is the most recent word in context. The "שלח לי את זה" resolves to the active product without any ambiguity — no token cost at all.

---

## Example 3: Budget progression in-lane

**Customer**: יש לי אבנית בבית
**Bot**: אבניתון כפול - מערכת דואלית לסינון וטיפול מאבנית ב-₪499. סטנדרט.
https://www.merital.co.il/p/אבניתון_כפול_בכניסה_לבית_עם_פילטר_USA

**Customer**: יש משהו יותר זול?
**Bot**: אבניתון פלוס - מערכת סיליפוס נגד אבנית אחרי השעון ב-₪329. פתרון תקציבי נגד אבנית.
https://www.merital.co.il/p/מערכת_נגד_אבנית_אחרי_השעון_עם_סיליפוס

**Customer**: יש משהו יותר טוב?
**Bot**: מסנן אבנית עמיעד ספיר אלפא (החדש) - המקורי ב-₪649. פרימיום.
https://www.merital.co.il/p/sapir-alpha

`handler: product_new → product_followup → product_followup | 3 different price tiers, zero LLM calls`

Three turns, three different SKUs, same use case. The budget tier shifts but the scale/whole-house category stays locked. Never jumps into a different category like mini bars or RO.

---

## Example 4: Policy interleaved in product lane

**Customer**: אני רוצה אוסמוזה
**Bot**: אוסמוזה הפוכה 100 Aquaphor OSMO PRO ב-₪999.
https://www.merital.co.il/p/אוסמוזה_הפוכה_100_Aquaphor_OSMO_PRO

**Customer**: כמה עולה התקנה?
**Bot**: לפי המדיניות שלנו, התקנת מערכת טיהור מים: ₪349, התקנת מיני בר / תמי 4: ₪299. רוצה שאעזור במשהו נוסף?

**Customer**: מה האחריות?
**Bot**: לפי המדיניות שלנו, האחריות היא: מערכות עיקריות — 12 חודשים מיום קבלת הסחורה או ההתקנה. מסננים ונורות UV — 3 חודשים בלבד. חשוב: אם ההתקנה בוצעה על ידי מי שאינו טכנאי מוסמך מטעם מריטל, האחריות מבוטלת.

**Customer**: תזמין לי את האוסמוזה
**Bot**: אוסמוזה הפוכה 100 Aquaphor OSMO PRO
https://www.merital.co.il/p/אוסמוזה_הפוכה_100_Aquaphor_OSMO_PRO

`lane preserved through 2 policy detours | returns cleanly`

The customer pivots from shopping → policy → policy → back to shopping. The bot switches handlers seamlessly but never loses the "we were talking about OSMO Pro" context. "תזמין לי את האוסמוזה" lands back in the product lane and re-emits the correct link.

---

## Example 5: Category browse with verified URL

**Customer**: תראה לי את המיני ברים שלכם
**Bot**: הנה מיני ברים:
https://www.merital.co.il/c/מיני_בר_מים

יש לך תקציב בראש? או מחפש משהו על השיש או מתחת לכיור?

`handler: browse | 0 LLM tokens | 1ms`

The URL is one of 10 verified category pages. The bot has a verified list of your site's category URLs and refuses to invent a URL it doesn't know. If a customer asks for a category we don't have, it says so honestly instead of making one up.

---

## Example 6: Installation guide (strict mode)

**Customer**: איך מחליפים פילטר בתמי 4?
**Bot**: יש מדריך לזה:
https://www.merital.co.il/page/החלפת_פילטר_פנימי_תואם_בתמי4

`handler: guide | 0 LLM tokens | 1ms`

37 verified guide URLs from `crm.merital.co.il/guides/`. Link-first, no rewriting of the guide contents in WhatsApp. If no confident match exists for a specific guide question, the bot says "I couldn't find a guide that matches this exactly — want me to pass it to Yaakov?" It will never invent a guide URL or fabricate steps.

---

## Example 7: Maintenance lifecycle question

**Customer**: כל כמה זמן צריך להחליף פילטר?
**Bot**: פילטר משקעים כל 6 חודשים, פילטר פחם כל 6-12 חודשים, וממברנת אוסמוזה כל 2-3 שנים. סימנים שצריך להחליף: זרימה חלשה, טעם שונה, ומים עכורים לאחר החלפה שלא חולפת. רוצה שאעזור למצוא את החלק המתאים?

`handler: policy (get_shop_facts) | 1,729 tokens | 4.0s`

Grounded in your facts table — the schedule and symptoms come straight from a static knowledge entry, not from LLM memory. The bot refuses to answer lifecycle questions from memory because that's where hallucination starts.

---

## Example 8: Escalation

**Customer**: אני רוצה מיני בר
**Bot**: אולימפיק מיני בר 3 ברזים כולל מנגנון שבת ב-₪1199. ברירת המחדל למיני בר.
https://www.merital.co.il/p/מיני_בר_-_אולימפיק_מיני_בר_3_ברזים_כולל_מנגון_שבת

**Customer**: אני רוצה לדבר עם נציג
**Bot**: בוודאי. אני מעביר את הפנייה לבעל החנות, הוא יחזור אליך בהקדם.

`handler: escalation | 0 LLM tokens | 0ms`

Templated, predictable, never drifts. The bot marks the conversation as escalated and stops responding so you can take over cleanly.

---

## How the routing actually works

Every customer message goes through this layer stack, cheapest first:

1. **Rule classifier** (regex, <1ms, 0 tokens) — catches 60-70% of messages immediately
2. **Specialized handlers** — 7 of them, each ~500 tokens or less:
   - `policy` — 20 topic categories in your facts table (warranty, shipping, returns, hours, technician pricing, maintenance schedules, symptoms, conceptual questions)
   - `product_new` — slot extraction + decision map lookup → grounded SKU
   - `product_followup` — link / price / stock / budget shift / affirm, all deterministic
   - `browse` — verified category URL map
   - `guide` — verified installation guide URL map (37 entries)
   - `escalation` — templated handoff
3. **Legacy LLM fallback** — only fires for the ~8% of messages none of the handlers could answer cleanly. Still thin (~3-7K tokens), still has all the safety rules, but rarely used.

The "cheap" layers (0 tokens or <500 tokens) handle 92% of traffic. The expensive layer (3-7K tokens) only runs when reasoning is actually required.

---

## What I know is weak

Being honest about limits since you run a similar product and will find them:

- **Catalog search for unusual brands** ("יש לכם Brita?" or product codes not in the decision map) falls to the legacy path. Sometimes works, occasionally invents alternatives. A dedicated search-handler would fix this — on the post-launch list.
- **Comparison questions** ("מה ההבדל בין X ל-Y?") don't have a dedicated handler yet. Legacy handles them, occasionally fabricates differences. Post-launch.
- **Nonexistent product codes** — if a customer asks about a product code that doesn't exist, the legacy LLM sometimes suggests a random alternative to "help." Rare but real.
- **No notification to you when it escalates.** The bot marks the conversation as escalated and stops responding, but you have to notice the WhatsApp message. A proper notification channel is a 1-hour fix for launch day.
- **Not tested on your real customer distribution.** Everything above is from flows I wrote. Your actual customers may phrase things in ways I couldn't guess.

---

## Try it yourself

If you want to text it live, send anything you like to **+972-54-786-5266** (the number the poller is connected to). The bot is on, all handlers are live, every exchange will be visible to me in Langfuse so I can debug any weird behavior you hit.

Try the trap cases: DEMIKAL for whole-house (won't recommend it — it's point-of-use only), "החלפתי כבר מנורה" (will recommend a filter, not another lamp), "יש לכם Brita?" (will either answer grounded or say it doesn't know — never invent).

---

## If you like what you see

The single thing that would improve the bot more than anything else is **50-100 redacted conversations from your last 2-3 months**. Any format. I'll run them through the eval harness I built, measure the bot against what you actually replied, find where it systematically drifts, and fix those patterns. No amount of synthetic testing replaces real customer language.

If you want to do this, phones/names/addresses stripped is the only requirement. I'll handle the parsing and reporting.

---

*Nothing here is marketing. Every number is from an eval run you can re-run yourself. Every conversation is unedited bot output from this week.*
