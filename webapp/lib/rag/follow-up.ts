// Heuristic detection of "follow-up" turns vs topic switches.
//
// Why we need this: when a customer talks about product A and then asks about
// product B, we must NOT pin product A into the new turn's retrieval — that
// causes the bot to keep talking about A even though the user moved on.
// This helper identifies the cases where pinning the prior active product
// is actually desired: pronoun references, short affirmatives, and
// detail/price questions that lack any new subject.

// Hebrew pronouns and reference words — "about it", "its price", "tell me"
const PRONOUN_REFERENCE_RE =
  /\b(עליו|עליה|אותו|אותה|שלו|שלה|בו|בה|אליו|אליה|ממנו|ממנה|לגביו|לגביה|הזה|הזאת|הזו|הם|הן)\b/;

// Short pure affirmatives — "yes", "sure", "ok" — with no substantive content
const SHORT_AFFIRMATIVE_RE =
  /^(כן|בטח|אוקיי|אוקי|בסדר|תודה|כמובן|ברור|סבבה|יאללה|ok|yes|sure)[\s!?.,]*$/i;

// Detail/price questions that lack any specific product reference
const DETAIL_QUESTION_RE =
  /^(ספר|תספר|תסביר|תגיד|פרטים|עוד פרטים|מה עוד|יותר|כמה זה|כמה הוא|כמה היא|כמה עולה|מחיר|המחיר|איך|איפה|למה)\b/;

// Combined: is this turn likely a follow-up to whatever we were just discussing?
// If yes, the caller should pin the conversation's active product.
// If no, treat the turn as a fresh topic — do not pin, and clear active_product_sku.
export function isFollowUpTurn(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;

  // Very short messages (1-2 words) are almost always follow-ups
  if (trimmed.split(/\s+/).length <= 2 && trimmed.length < 20) {
    return true;
  }

  if (PRONOUN_REFERENCE_RE.test(trimmed)) return true;
  if (SHORT_AFFIRMATIVE_RE.test(trimmed)) return true;
  if (DETAIL_QUESTION_RE.test(trimmed)) return true;

  return false;
}
