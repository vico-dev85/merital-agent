/**
 * Guide intent classifier — maps a customer message to a guide type.
 *
 * Separate from the routing intent classifier (which decides whether to enter
 * the guide handler at all). This classifier answers: *which kind* of guide
 * does the customer need?
 *
 * Used as input to guide-resolver.ts before querying the dataset.
 * Patterns are ordered from most-specific to least-specific.
 * Returns 'unknown' when the message doesn't clearly signal a type.
 */

export type GuideIntent = 'install' | 'replace' | 'troubleshoot' | 'errors' | 'unknown';

const PATTERNS: Array<{ intent: GuideIntent; pattern: RegExp }> = [
  // Error codes — most specific, must come before troubleshoot
  {
    intent: 'errors',
    pattern: /קוד\s*(?:שגיאה|תקלה)|error\s*code|\bE\d{1,3}\b/i,
  },
  // Replace — before install (both involve instructional guides)
  {
    intent: 'replace',
    pattern:
      /החלפת?\s*(?:פילטר|מסנן|סנן|נורה|מנורה|פיה|ברז|גומיה|ערכה)|להחליף|מחליפים|ערכת\s*החלפה|סט\s*(?:שנתי|פילטרים|שנה)|תחלף|ניתן\s*להחליף/i,
  },
  // Install
  {
    intent: 'install',
    pattern:
      /(?:איך\s*)?מתקינ|התקנ(?:ה|ת|י)|להתקין|מדריך\s*התקנ|הוראות\s*(?:התקנ|חיבור)/i,
  },
  // Troubleshoot — broadest, last
  {
    intent: 'troubleshoot',
    pattern:
      /תקלה|בעיה|לא\s*עובד|זרם\s*חלש|לחץ\s*נמוך|פתרון\s*בעיות|לא\s*מסנן|מסנן\s*לא|אין\s*מים|למה\s*(?:לא|זה)|לא\s*פועל/i,
  },
];

export function classifyGuideIntent(message: string): GuideIntent {
  for (const { intent, pattern } of PATTERNS) {
    if (pattern.test(message)) return intent;
  }
  return 'unknown';
}
