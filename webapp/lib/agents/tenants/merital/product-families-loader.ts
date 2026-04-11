import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const KNOWLEDGE_DIR = path.join(
  process.cwd(),
  'lib',
  'agents',
  'tenants',
  'merital',
  'knowledge'
);

export type ProductFamilyItem = {
  sku: string;
  title: string;
  distinguishing?: string;
  role?: string;
  install?: string;
};

export type ProductFamily = {
  family_id: string;
  family_name_he: string;
  total_products_in_catalog: number;
  main_units: ProductFamilyItem[];
  replacement_parts: ProductFamilyItem[];
  accessories: ProductFamilyItem[];
  disambiguation_question: string;
};

export type CompatibilityClaim = {
  title: string;
  compatible_with: string[];
  description_snippet: string;
};

export type ProductFamilyData = {
  families: Record<string, ProductFamily>;
  compatibility_claims: Record<string, CompatibilityClaim>;
};

type RawFamily = {
  family_id: string;
  family_name_he?: string;
  total_products_in_catalog?: number;
  main_units?: Array<Partial<ProductFamilyItem>>;
  replacement_parts?: Array<Partial<ProductFamilyItem>>;
  accessories?: Array<Partial<ProductFamilyItem>>;
  disambiguation_question?: string;
};

type RawCompatibilityClaim = {
  title?: string;
  compatible_with?: string[];
  description_snippet?: string;
};

type RawYaml = {
  families?: RawFamily[];
  compatibility_claims?: Record<string, RawCompatibilityClaim>;
};

function normalizeItem(raw: Partial<ProductFamilyItem>): ProductFamilyItem {
  return {
    sku: raw.sku ?? '',
    title: raw.title ?? '',
    distinguishing: raw.distinguishing,
    role: raw.role,
    install: raw.install,
  };
}

let cached: ProductFamilyData | null = null;

export function loadProductFamilies(): ProductFamilyData {
  if (cached) return cached;

  const raw = yaml.load(
    fs.readFileSync(path.join(KNOWLEDGE_DIR, 'product-relationships.yaml'), 'utf-8')
  ) as RawYaml;

  const families: Record<string, ProductFamily> = {};
  for (const f of raw.families ?? []) {
    families[f.family_id] = {
      family_id: f.family_id,
      family_name_he: f.family_name_he ?? f.family_id,
      total_products_in_catalog: f.total_products_in_catalog ?? 0,
      main_units: (f.main_units ?? []).map(normalizeItem),
      replacement_parts: (f.replacement_parts ?? []).map(normalizeItem),
      accessories: (f.accessories ?? []).map(normalizeItem),
      disambiguation_question: f.disambiguation_question ?? '',
    };
  }

  const compatibility_claims: Record<string, CompatibilityClaim> = {};
  for (const [sku, claim] of Object.entries(raw.compatibility_claims ?? {})) {
    compatibility_claims[sku] = {
      title: claim.title ?? '',
      compatible_with: claim.compatible_with ?? [],
      description_snippet: claim.description_snippet ?? '',
    };
  }

  cached = { families, compatibility_claims };
  return cached;
}
