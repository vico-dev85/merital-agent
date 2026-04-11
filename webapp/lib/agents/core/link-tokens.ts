const TOKEN_PATTERN = /\[\[PRODUCT:([A-Za-z0-9_\-]+)\]\]/g;

export function parseLinkTokens(text: string): {
  cleanedText: string;
  skus: string[];
} {
  const skus: string[] = [];
  const cleanedText = text.replace(TOKEN_PATTERN, (_, sku) => {
    skus.push(sku);
    return '';
  }).replace(/\s{2,}/g, ' ').trim();
  return { cleanedText, skus };
}

export function hasLinkToken(text: string, sku: string): boolean {
  return new RegExp(`\\[\\[PRODUCT:${sku.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\]\\]`).test(text);
}

export function stripLinkTokens(text: string): string {
  return text.replace(TOKEN_PATTERN, '').replace(/\s{2,}/g, ' ').trim();
}
