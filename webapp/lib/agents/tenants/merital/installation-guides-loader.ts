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

export type InstallationGuide = {
  id: string;
  title_he: string;
  product_families: string[];
  summary_he: string;
  steps_he: string[];
  notes_he: string;
  source_url: string;
  videos: string[];
};

type RawGuide = {
  id: string;
  title_he?: string;
  page_title?: string;
  product_families?: string[];
  source_url?: string;
  summary_he?: string;
  prerequisites_he?: string[];
  tools_he?: string[];
  equipment_he?: string[];
  requirements_he?: string[];
  steps_he?: string[];
  install_he?: string[];
  notes_he?: string;
  critical_note_he?: string;
  safety_he?: string[];
  videos?: string[];
};

type RawYaml = {
  guides?: RawGuide[];
};

function flattenSteps(raw: RawGuide): string[] {
  const parts: string[] = [];
  if (raw.prerequisites_he && raw.prerequisites_he.length > 0) {
    parts.push(...raw.prerequisites_he.map((p) => `הכנה: ${p}`));
  }
  const equipment = raw.tools_he ?? raw.equipment_he ?? raw.requirements_he;
  if (equipment && equipment.length > 0) {
    parts.push(...equipment.map((p) => `ציוד: ${p}`));
  }
  const steps = raw.steps_he ?? raw.install_he ?? [];
  parts.push(...steps);
  if (raw.safety_he && raw.safety_he.length > 0) {
    parts.push(...raw.safety_he.map((p) => `בטיחות: ${p}`));
  }
  return parts;
}

function flattenNotes(raw: RawGuide): string {
  const bits: string[] = [];
  if (raw.critical_note_he) bits.push(raw.critical_note_he);
  if (raw.notes_he) bits.push(raw.notes_he);
  return bits.join('\n\n').trim();
}

let cached: Record<string, InstallationGuide> | null = null;

export function loadInstallationGuides(): Record<string, InstallationGuide> {
  if (cached) return cached;

  const raw = yaml.load(
    fs.readFileSync(path.join(KNOWLEDGE_DIR, 'installation-guides.yaml'), 'utf-8')
  ) as RawYaml;

  const guides: Record<string, InstallationGuide> = {};
  for (const g of raw.guides ?? []) {
    guides[g.id] = {
      id: g.id,
      title_he: g.title_he ?? g.page_title ?? g.id,
      product_families: g.product_families ?? [],
      summary_he: g.summary_he ?? '',
      steps_he: flattenSteps(g),
      notes_he: flattenNotes(g),
      source_url: g.source_url ?? '',
      videos: g.videos ?? [],
    };
  }

  cached = guides;
  return cached;
}
