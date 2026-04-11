import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import type { KnowledgeBase, VocabularyMap, BrandInfo } from '../../core/types';

const KNOWLEDGE_DIR = path.join(process.cwd(), 'lib', 'agents', 'tenants', 'merital', 'knowledge');

type RawVocabularyYaml = {
  aliases?: Record<string, {
    canonical: string;
    category: string;
    brands_to_surface?: string[];
    search_hint?: string;
  }>;
  brand_spellings?: Record<string, string[]>;
};

type RawBrandsYaml = {
  brands?: Array<{
    name: string;
    name_he?: string;
    category?: string;
    variants?: Array<{ name: string; notes?: string }>;
    compatibility_notes?: string;
    owner_perspective?: string[];
    common_questions?: string[];
    things_to_avoid?: string[];
  }>;
};

let cached: KnowledgeBase | null = null;

export function loadMeritalKnowledgeBase(): KnowledgeBase {
  if (cached) return cached;

  const vocabRaw = yaml.load(
    fs.readFileSync(path.join(KNOWLEDGE_DIR, 'vocabulary.yaml'), 'utf-8')
  ) as RawVocabularyYaml;

  const brandsRaw = yaml.load(
    fs.readFileSync(path.join(KNOWLEDGE_DIR, 'brands.yaml'), 'utf-8')
  ) as RawBrandsYaml;

  const domainMd = fs.readFileSync(path.join(KNOWLEDGE_DIR, 'domain.md'), 'utf-8');
  const troubleshootingMd = fs.readFileSync(path.join(KNOWLEDGE_DIR, 'troubleshooting.md'), 'utf-8');

  const vocabulary: VocabularyMap = {
    aliases: {},
    brandSpellings: vocabRaw.brand_spellings ?? {},
  };

  for (const [phrase, alias] of Object.entries(vocabRaw.aliases ?? {})) {
    vocabulary.aliases[phrase] = {
      canonical: alias.canonical,
      category: alias.category,
      brandsToSurface: alias.brands_to_surface ?? [],
      searchHint: alias.search_hint ?? '',
    };
  }

  const brands: BrandInfo[] = (brandsRaw.brands ?? []).map((b) => ({
    name: b.name,
    nameHe: b.name_he ?? b.name,
    category: b.category ?? 'unknown',
    variants: b.variants ?? [],
    compatibilityNotes: b.compatibility_notes ?? '',
    ownerPerspective: b.owner_perspective ?? [],
    commonQuestions: b.common_questions ?? [],
    thingsToAvoid: b.things_to_avoid,
  }));

  cached = {
    vocabulary,
    brands,
    domain: domainMd,
    troubleshooting: troubleshootingMd,
  };

  return cached;
}
