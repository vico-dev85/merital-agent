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
  // Order status — where's my package / tracking
  {
    re: /(איפה.*(הזמנה|משלוח|חבילה)|מתי.*יגיע|לא קיבלתי|לא הגיע|not arrived|tracking|where.*order|where.*my package)/i,
    reason: 'order_status',
    text: 'אני מעביר את הפנייה לבעל החנות, הוא יוכל לבדוק את סטטוס ההזמנה שלך.',
  },
  // Returns / refunds / cancellations
  {
    re: /(החזר כספי|להחזיר|ביטול הזמנה|לבטל.*הזמנה|refund|return.*item|cancel.*order)/i,
    reason: 'returns',
    text: 'נושא החזרות וביטולים מטופל ישירות ע"י בעל החנות. אני מעביר אליו את הפנייה.',
  },
  // Explicit human / representative request
  {
    re: /(בן אדם|איש צוות|נציג|מנהל|בעלים|אנושי|אדם אמיתי|מישהו אמיתי|לדבר עם מישהו|speak.*human|talk.*person|real person|agent|representative)/i,
    reason: 'human_request',
    text: 'בוודאי. אני מעביר את הפנייה לבעל החנות, הוא יחזור אליך בהקדם.',
  },
  // Complaints / frustration
  {
    re: /(תלונה|מאוכזב|לא עובד|התקלקל|דולף|פגום|complaint|disappointed|broken|not working|defective)/i,
    reason: 'complaint',
    text: 'מצטער לשמוע את זה. אני מעביר את הפנייה לבעל החנות כדי שיטפל בעניין אישית.',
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
