import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const RELATIONSHIPS_PATH = path.join(
  process.cwd(),
  'lib',
  'agents',
  'tenants',
  'merital',
  'knowledge',
  'product-relationships.yaml',
);

export type RelationshipsPart = {
  sku: string;
  title: string;
  distinguishing?: string;
  role?: string;
  install?: string;
};

export type RelationshipsFamily = {
  family_id: string;
  family_name_he: string;
  disambiguation_question?: string;
  replacement_parts: RelationshipsPart[];
  accessories: RelationshipsPart[];
};

type RawYaml = {
  families: Array<{
    family_id: string;
    family_name_he: string;
    disambiguation_question?: string;
    replacement_parts?: RelationshipsPart[];
    accessories?: RelationshipsPart[];
  }>;
};

let cached: Map<string, RelationshipsFamily> | null = null;

export function loadProductRelationships(): Map<string, RelationshipsFamily> {
  if (cached) return cached;

  const raw = yaml.load(fs.readFileSync(RELATIONSHIPS_PATH, 'utf-8')) as RawYaml;

  cached = new Map(
    (raw.families ?? []).map((f) => [
      f.family_id,
      {
        family_id: f.family_id,
        family_name_he: f.family_name_he,
        disambiguation_question: f.disambiguation_question,
        replacement_parts: f.replacement_parts ?? [],
        accessories: f.accessories ?? [],
      },
    ]),
  );
  return cached;
}
