import { fetchCatalog } from '../algolia/fetch';
import {
  transformProduct,
  buildEmbeddableText,
  type MeritalProductRow,
} from './transform';
import { embedMany, EMBEDDING_MODEL } from './embed';
import { generateOneLineBatch } from './one-line';
import { createServiceClient } from '../supabase/server';
import { TABLES } from '../supabase/schema';

export interface IngestStats {
  totalFromAlgolia: number;
  activeAfterFilter: number;
  inserted: number;
  updated: number;
  unchanged: number;
  embeddingsComputed: number;
  oneLinesGenerated: number;
  durationMs: number;
}

export async function runIngest(opts: { forceReembed?: boolean } = {}): Promise<IngestStats> {
  const started = Date.now();
  const supabase = createServiceClient();

  console.log('→ Fetching catalog from Algolia...');
  const catalog = await fetchCatalog({ hitsPerPage: 1000 });
  console.log(`  fetched ${catalog.hits.length} hits (nbHits=${catalog.nbHits})`);

  console.log('→ Transforming + filtering active products...');
  const rows: MeritalProductRow[] = catalog.hits
    .map(transformProduct)
    .filter((row) => row.is_active);
  console.log(`  ${rows.length} active products (dropped ${catalog.hits.length - rows.length} inactive)`);

  console.log('→ Loading existing content hashes from Supabase...');
  const { data: existing, error: fetchError } = await supabase
    .from(TABLES.products)
    .select('sku, content_hash');
  if (fetchError) {
    throw new Error(`Failed to load existing products: ${fetchError.message}`);
  }

  const existingHashes = new Map<string, string>();
  for (const row of existing || []) {
    existingHashes.set(row.sku, row.content_hash);
  }
  console.log(`  ${existingHashes.size} existing rows in DB`);

  // Partition: changed vs unchanged (or everything if force-reembed)
  const changed: MeritalProductRow[] = [];
  let unchanged = 0;
  for (const row of rows) {
    if (!opts.forceReembed && existingHashes.get(row.sku) === row.content_hash) {
      unchanged++;
    } else {
      changed.push(row);
    }
  }
  console.log(`  ${changed.length} changed/new, ${unchanged} unchanged${opts.forceReembed ? ' (force-reembed)' : ''}`);

  let inserted = 0;
  let updated = 0;
  let oneLinesGenerated = 0;

  if (changed.length > 0) {
    console.log('→ Generating one-line Hebrew summaries (gpt-4o-mini)...');
    const oneLines = await generateOneLineBatch(changed);
    for (const row of changed) {
      row.one_line_he = oneLines.get(row.sku) ?? null;
    }
    oneLinesGenerated = oneLines.size;

    console.log('→ Upserting products to Supabase...');
    for (let i = 0; i < changed.length; i += 100) {
      const batch = changed.slice(i, i + 100);
      const { error: upsertError } = await supabase
        .from(TABLES.products)
        .upsert(batch, { onConflict: 'sku' });
      if (upsertError) {
        throw new Error(`Upsert failed at batch ${i}: ${upsertError.message}`);
      }
      for (const row of batch) {
        if (existingHashes.has(row.sku)) updated++;
        else inserted++;
      }
      console.log(`  upserted ${Math.min(i + 100, changed.length)}/${changed.length}`);
    }

    console.log(`→ Computing Cohere ${EMBEDDING_MODEL} embeddings...`);
    const embeddingInputs = changed.map((row) => ({
      sku: row.sku,
      text: buildEmbeddableText(row),
    }));
    const embeddings = await embedMany(embeddingInputs);

    console.log('→ Upserting embeddings to Supabase...');
    for (let i = 0; i < embeddings.length; i += 100) {
      const batch = embeddings.slice(i, i + 100).map((e) => ({
        product_sku: e.sku,
        embedding: e.embedding,
        embedded_text: e.embeddedText,
        model: EMBEDDING_MODEL,
      }));
      const { error: embedError } = await supabase
        .from(TABLES.productEmbeddings)
        .upsert(batch, { onConflict: 'product_sku' });
      if (embedError) {
        throw new Error(`Embedding upsert failed at batch ${i}: ${embedError.message}`);
      }
      console.log(`  upserted ${Math.min(i + 100, embeddings.length)}/${embeddings.length}`);
    }

    return {
      totalFromAlgolia: catalog.hits.length,
      activeAfterFilter: rows.length,
      inserted,
      updated,
      unchanged,
      embeddingsComputed: embeddings.length,
      oneLinesGenerated,
      durationMs: Date.now() - started,
    };
  }

  return {
    totalFromAlgolia: catalog.hits.length,
    activeAfterFilter: rows.length,
    inserted: 0,
    updated: 0,
    unchanged,
    embeddingsComputed: 0,
    oneLinesGenerated: 0,
    durationMs: Date.now() - started,
  };
}
