/**
 * Shared recall-signal constants — used by both intent-classifier.ts and
 * product-followup-handler.ts. Lives here to avoid importing a handler from
 * the classifier (which would reverse the dependency direction).
 */

// Matches messages where the customer is pointing back to something the bot
// previously said/showed. Presence of these phrases means the customer is
// recalling a past recommendation, NOT making a fresh shopping request.
export const RECALL_SIGNAL =
  /(?:שדיברנו|שהצעת|שאמרת|שהראית|שציינת|שדיברת(?:\s+עליה?|\s+על\s+זה)?|המוצר\s+ש|שהמלצת|שהצגת|שהזכרת|שאמרת\s+עליו|הקישור\s+ל(?:אותו|אותה|אותם)|לאותו\s+(?:מוצר|מערכת|מסנן|פתרון))/i;
