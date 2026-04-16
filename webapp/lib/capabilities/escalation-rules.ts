import type { CapabilityResult } from './types';
import type { EscalationReason } from '../rag/types';

const CAPABILITY_NAME = 'escalation_rules';

// Ordered list of escalation patterns. First match wins.
// Deterministic pre-LLM escalation for the most obvious cases — saves token cost,
// gives instant response, and doesn't depend on LLM reliability for critical decisions
// like "customer wants a human" or "customer is asking about a shipping issue".
//
// The LLM decide layer in lib/rag/decide.ts ALSO handles these as a fallback, so this
// is belt-and-suspenders: if a rule here misses, the LLM still catches it.
const RULES: Array<{ re: RegExp; reason: EscalationReason; text: string }> = [
  // Image / photo request — customer asks if they can send a photo
  {
    re: /(?:אפשר|יכול|אני\s*שולח?|לשלוח?)\s*(?:תמונה|תמונות|תצלום|צילום|פוטו|photo|image|pic\b)/i,
    reason: 'out_of_scope',
    text: 'אני לא רואה תמונות — רק טקסט. תאר בכתב מה אתה צריך ואני אנסה לעזור, או אעביר ליעקב.',
  },
  // Order status — where's my package / tracking
  {
    re: /(איפה.*(הזמנה|משלוח|חבילה)|מתי.*יגיע|לא קיבלתי|לא הגיע|not arrived|tracking|where.*order|where.*my package)/i,
    reason: 'order_status',
    text: 'אני מעביר את הפנייה לבעל החנות, הוא יוכל לבדוק את סטטוס ההזמנה שלך.',
  },
  // Returns / refunds / cancellations.
  // NOTE: "להחזיר" alone was removed — it also fires on "מה המדיניות להחזיר?"
  // (policy question) which the policy handler should answer, not escalate.
  // Keep only unambiguous action signals: explicit refund demand or cancellation.
  {
    re: /(החזר כספי|ביטול הזמנה|לבטל.*הזמנה|refund|return.*item|cancel.*order)/i,
    reason: 'returns',
    text: 'נושא החזרות וביטולים מטופל ישירות ע"י בעל החנות. אני מעביר אליו את הפנייה.',
  },
  // Explicit human / representative request.
  // "בן אדם" alone matched too broadly — "בן אדם רגיל" (regular person) is NOT a human request.
  // Use "בן אדם" only when it's NOT followed by רגיל/ממוצע/פשוט (descriptors for a generic person).
  {
    re: /(בן\s*אדם(?!\s*(?:רגיל|ממוצע|פשוט))|איש צוות|נציג|מנהל|בעלים|אנושי|אדם אמיתי|מישהו אמיתי|לדבר עם מישהו|speak.*human|talk.*person|real person|agent|representative)/i,
    reason: 'human_request',
    text: 'אני מעביר את הפנייה לבעל החנות, הוא יחזור אליך בהקדם.',
  },
  // Complaints / frustration
  {
    re: /(תלונה|מאוכזב|לא עובד|התקלקל|דולף|פגום|complaint|disappointed|broken|not working|defective)/i,
    reason: 'complaint',
    text: 'מצטער לשמוע את זה. אני מעביר את הפנייה ליעקב שיטפל בעניין אישית. אם דחוף — 055-966-1561.',
  },
];

// Try to match a pre-LLM escalation rule. Returns null if no match → router continues.
export function tryEscalationRules(message: string): CapabilityResult | null {
  for (const rule of RULES) {
    if (rule.re.test(message)) {
      return {
        action: 'escalate',
        text: rule.text,
        reason: rule.reason,
        capability: CAPABILITY_NAME,
      };
    }
  }
  return null;
}
