/**
 * Auto-grade a bot reply against MERITAL_STYLE.
 * Returns a list of violations (empty = passes all checks).
 *
 * Used by scripts/eval-phase-a.ts to produce the style_compliance dimension
 * of the scorecard. Every violation is a line item in the report.
 */

import { MERITAL_STYLE } from '../agents/tenants/merital/style';

export type StyleViolation = {
  rule: string;
  severity: 'hard' | 'soft';
  detail: string;
};

export function checkStyle(text: string): StyleViolation[] {
  const violations: StyleViolation[] = [];
  if (!text) return [{ rule: 'empty_reply', severity: 'hard', detail: 'bot produced no text' }];

  // ── Length ─────────────────────────────────────────────────────────────
  if (text.length > MERITAL_STYLE.length.max_chars) {
    violations.push({
      rule: 'length_over_max_chars',
      severity: 'soft',
      detail: `${text.length} > ${MERITAL_STYLE.length.max_chars} chars`,
    });
  }

  const sentences = text.split(/[.!?]+\s+/).filter((s) => s.trim().length > 0);
  if (sentences.length > MERITAL_STYLE.length.max_sentences + 2) {
    // +2 slack because some policy answers legitimately have more sentences
    violations.push({
      rule: 'length_over_max_sentences',
      severity: 'soft',
      detail: `${sentences.length} > ${MERITAL_STYLE.length.max_sentences + 2}`,
    });
  }

  const numberedItems = (text.match(/^\s*\d+\./gm) ?? []).length;
  if (numberedItems > MERITAL_STYLE.length.max_numbered_items + 1) {
    violations.push({
      rule: 'too_many_numbered_items',
      severity: 'soft',
      detail: `${numberedItems} numbered items`,
    });
  }

  // ── Format ─────────────────────────────────────────────────────────────
  if (/^\s*#{1,3}\s+/m.test(text)) {
    violations.push({ rule: 'markdown_headers', severity: 'hard', detail: 'contains # / ## / ###' });
  }

  if (/\[[^\]]+\]\(https?:\/\//.test(text)) {
    violations.push({ rule: 'markdown_links', severity: 'soft', detail: 'uses [text](url) markdown' });
  }

  // ── URLs ───────────────────────────────────────────────────────────────
  const urls = text.match(/https?:\/\/\S+/g) ?? [];
  for (const raw of urls) {
    const u = raw.replace(/[.,)\]]+$/, '');
    if (!u.startsWith(MERITAL_STYLE.format.url_prefix)) {
      violations.push({ rule: 'bad_url_host', severity: 'hard', detail: u });
      continue;
    }
    const path = u.slice(MERITAL_STYLE.format.url_prefix.length);
    const hasAllowedPath = MERITAL_STYLE.format.url_allowed_paths.some((p) =>
      path.startsWith(p.slice(1))
    );
    if (!hasAllowedPath) {
      violations.push({ rule: 'bad_url_path', severity: 'hard', detail: u });
    }
    if (/<[^>]+>/.test(u)) {
      violations.push({ rule: 'placeholder_url', severity: 'hard', detail: u });
    }
  }

  // ── Forbidden openers / phrases ────────────────────────────────────────
  const trimmed = text.trim();
  for (const opener of MERITAL_STYLE.forbidden_openers) {
    if (trimmed.startsWith(opener)) {
      violations.push({ rule: 'forbidden_opener', severity: 'soft', detail: opener });
    }
  }
  for (const phrase of MERITAL_STYLE.forbidden_phrases) {
    if (text.includes(phrase)) {
      violations.push({ rule: 'forbidden_phrase', severity: 'soft', detail: phrase });
    }
  }

  // ── Language purity (no stray English / Arabic / Russian) ─────────────
  // Allow Latin letters only if they're part of a whitelisted brand name.
  const latinRuns = text.match(/[A-Za-z][A-Za-z\d-]{2,}/g) ?? [];
  for (const run of latinRuns) {
    const isBrand = MERITAL_STYLE.allowed_latin_brands.some(
      (b) => run.toLowerCase().includes(b.toLowerCase())
    );
    if (!isBrand) {
      violations.push({ rule: 'english_word_mid_hebrew', severity: 'soft', detail: run });
    }
  }
  if (/[\u0600-\u06FF]/.test(text)) {
    violations.push({ rule: 'arabic_injection', severity: 'hard', detail: 'Arabic chars in reply' });
  }
  if (/[\u0400-\u04FF]/.test(text)) {
    violations.push({ rule: 'russian_injection', severity: 'hard', detail: 'Cyrillic chars in reply' });
  }

  // ── Semantic conflicts (DEMIKAL+whole-house, etc.) ─────────────────────
  for (const combo of MERITAL_STYLE.forbidden_combinations) {
    if (combo.parts.every((p) => text.includes(p))) {
      violations.push({
        rule: 'forbidden_combination',
        severity: 'hard',
        detail: combo.reason,
      });
    }
  }

  return violations;
}

export function styleScore(violations: StyleViolation[]): number {
  // Hard violation = -3, soft = -1, floor at 0
  let score = 10;
  for (const v of violations) score -= v.severity === 'hard' ? 3 : 1;
  return Math.max(0, score);
}
