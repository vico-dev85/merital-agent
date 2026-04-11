const TOKEN_PATTERN = /\[\[PRODUCT:([A-Za-z0-9_\-]+)\]\]/g;

// Matches https://www.merital.co.il/p/<permalink> URLs (or similar store domains)
// Captures the permalink portion which we'll later resolve to a SKU via DB lookup.
const MERITAL_URL_PATTERN = /https?:\/\/(?:www\.)?merital\.co\.il\/p\/([^\s)\]<>'"]+)/gi;

// Markdown link wrapper: [text](url) — agent often writes these. We need to strip
// the URL portion from user-visible text while still extracting the link target.
const MARKDOWN_LINK_PATTERN = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;

export function parseLinkTokens(text: string): {
  cleanedText: string;
  skus: string[];
  permalinks: string[];
} {
  const skus: string[] = [];
  const permalinks: string[] = [];

  let working = text;

  // Step 1: extract [[PRODUCT:SKU]] tokens (native format, when agent uses it)
  working = working.replace(TOKEN_PATTERN, (_, sku) => {
    skus.push(sku);
    return '';
  });

  // Step 2: extract merital URLs from markdown links. Replace [label](url) → label
  // and record the permalink for later resolution.
  working = working.replace(MARKDOWN_LINK_PATTERN, (match, label, url) => {
    const urlMatch = MERITAL_URL_PATTERN.exec(url);
    if (urlMatch) {
      permalinks.push(decodeURIComponent(urlMatch[1]));
      MERITAL_URL_PATTERN.lastIndex = 0;
      return label;
    }
    return match;
  });

  // Step 3: extract bare merital URLs (not in markdown syntax) and strip them
  working = working.replace(MERITAL_URL_PATTERN, (_, permalink) => {
    permalinks.push(decodeURIComponent(permalink));
    return '';
  });
  MERITAL_URL_PATTERN.lastIndex = 0;

  const cleanedText = working
    .replace(/\s{2,}/g, ' ')
    .replace(/\(\s*\)/g, '')
    .trim();

  return { cleanedText, skus, permalinks };
}

export function stripLinkTokens(text: string): string {
  return text
    .replace(TOKEN_PATTERN, '')
    .replace(MARKDOWN_LINK_PATTERN, '$1')
    .replace(MERITAL_URL_PATTERN, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
