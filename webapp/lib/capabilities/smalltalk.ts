import type { CapabilityResult } from './types';

const CAPABILITY_NAME = 'smalltalk';

// IMPORTANT: do NOT use \b in these patterns. In JavaScript, \b matches the boundary
// between an ASCII word char [a-zA-Z0-9_] and a non-word char. Hebrew characters are
// non-word, so \b between two Hebrew characters or between Hebrew and punctuation
// fails to match — the whole regex silently returns false. Use an explicit terminator
// group instead: (?:\s|[!?,.]|$)

const GREETING_RE =
  /^(שלום|היי|הי|אהלן|מה נשמע|מה קורה|בוקר טוב|ערב טוב|לילה טוב|hi|hello|hey)(?:\s|[!?,.]|$)/i;

const THANKS_RE =
  /^(תודה|אחלה|מעולה|מושלם|סבבה|אין בעד מה|כל טוב|להתראות|ביי|thanks|thank you|bye)(?:\s|[!?,.]|$)/i;

// Max word count for a message to be considered pure smalltalk.
// Set to 3 to catch common 3-word greetings like "שלום ערב טוב", "אהלן מה נשמע",
// "שלום יש שאלה" — while still letting 4+ word messages with real content through
// (e.g., "היי אני צריך פילטר" = greeting + clear intent).
const MAX_SMALLTALK_WORDS = 3;

// Try to match greeting/thanks patterns. Returns null if no match → router continues.
// Zero LLM cost, instant response for the most common trivial turns.
export function trySmalltalk(message: string): CapabilityResult | null {
  const trimmed = message.trim();
  if (!trimmed) return null;

  // Guard against matching a greeting prefix on a longer substantive message
  // (e.g., "שלום, אני צריך פילטר לתמי 4" shouldn't be short-circuited).
  const wordCount = trimmed.split(/\s+/).length;
  if (wordCount > MAX_SMALLTALK_WORDS) return null;

  if (GREETING_RE.test(trimmed)) {
    return {
      action: 'answer',
      text: 'היי! במה אפשר לעזור?',
      products: [],
      capability: CAPABILITY_NAME,
    };
  }

  if (THANKS_RE.test(trimmed)) {
    return {
      action: 'answer',
      text: 'בשמחה! אם יעלו עוד שאלות - אני כאן.',
      products: [],
      capability: CAPABILITY_NAME,
    };
  }

  return null;
}
