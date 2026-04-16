/**
 * Pull Langfuse traces and dump everything useful — input, output, tool calls,
 * token usage, intent, handler. The JSON download from the dashboard strips
 * input/output content; this script uses the public API which includes them.
 *
 * Usage:
 *   npx tsx scripts/inspect-langfuse.ts <traceId> [<traceId> ...]
 *   npx tsx scripts/inspect-langfuse.ts --recent [N]      # last N traces (default 10)
 *   npx tsx scripts/inspect-langfuse.ts --session <id>    # all traces from one chat
 */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

const PUBLIC_KEY = process.env.LANGFUSE_PUBLIC_KEY!;
const SECRET_KEY = process.env.LANGFUSE_SECRET_KEY!;
const HOST = process.env.LANGFUSE_HOST ?? 'https://cloud.langfuse.com';

if (!PUBLIC_KEY || !SECRET_KEY) {
  console.error('Missing LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY');
  process.exit(1);
}

const auth = Buffer.from(`${PUBLIC_KEY}:${SECRET_KEY}`).toString('base64');

async function getTrace(id: string) {
  const r = await fetch(`${HOST}/api/public/traces/${id}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!r.ok) {
    console.error(`HTTP ${r.status} fetching trace ${id}`);
    return null;
  }
  return r.json() as Promise<any>;
}

async function listRecent(limit: number, sessionId?: string): Promise<string[]> {
  const params = new URLSearchParams({ limit: String(limit), orderBy: 'timestamp.desc' });
  if (sessionId) params.set('sessionId', sessionId);
  const r = await fetch(`${HOST}/api/public/traces?${params}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!r.ok) {
    console.error(`HTTP ${r.status} listing traces`);
    return [];
  }
  const body = (await r.json()) as { data?: Array<{ id: string }> };
  return (body.data ?? []).map((t) => t.id);
}

function preview(s: unknown, max = 400): string {
  if (s == null) return '∅';
  const str = typeof s === 'string' ? s : JSON.stringify(s);
  return str.length > max ? str.slice(0, max) + '…' : str;
}

async function main() {
  const args = process.argv.slice(2);
  let ids: string[] = [];

  if (args[0] === '--recent') {
    const n = parseInt(args[1] ?? '10', 10);
    ids = await listRecent(n);
    console.log(`Fetched ${ids.length} most recent traces.\n`);
  } else if (args[0] === '--session') {
    if (!args[1]) { console.error('usage: --session <chatId>'); process.exit(1); }
    ids = await listRecent(50, args[1]);
    console.log(`Fetched ${ids.length} traces for session ${args[1]}.\n`);
  } else {
    ids = args;
  }

  if (ids.length === 0) {
    console.error('No trace IDs to inspect.');
    console.error('usage: tsx scripts/inspect-langfuse.ts <traceId> [...]');
    console.error('       tsx scripts/inspect-langfuse.ts --recent [N]');
    console.error('       tsx scripts/inspect-langfuse.ts --session <chatId>');
    process.exit(1);
  }

  for (const id of ids) {
    const trace = await getTrace(id);
    if (!trace) continue;

    console.log('\n' + '='.repeat(70));
    console.log(`TRACE  ${trace.id}`);
    console.log(`  ts:        ${trace.timestamp}`);
    console.log(`  name:      ${trace.name ?? '∅'}`);
    console.log(`  session:   ${trace.sessionId ?? '∅'}`);
    console.log(`  user:      ${trace.userId ?? '∅'}`);
    console.log(`  latency:   ${trace.latency}s`);
    console.log(`  metadata:  ${preview(trace.metadata, 200)}`);
    console.log('');
    console.log(`  INPUT:     ${preview(trace.input, 600)}`);
    console.log(`  OUTPUT:    ${preview(trace.output, 600)}`);
    console.log('');

    const obs = trace.observations ?? [];
    console.log(`  ${obs.length} observation(s):`);
    for (const o of obs) {
      const u = o.usageDetails ?? o.usage ?? {};
      const totalIn = (u.input ?? 0) + (u.input_cached_tokens ?? 0);
      const tools = o.toolCallNames ?? [];
      console.log(`  ─ ${o.type}  ${o.name}`);
      if (o.type === 'GENERATION') {
        console.log(`      tokens: in=${u.input ?? 0} cached=${u.input_cached_tokens ?? 0} out=${u.output ?? 0}  (sum_in=${totalIn})`);
        console.log(`      model:  ${o.model}`);
        if (tools.length) console.log(`      tools:  ${tools.join(', ')}`);
      }
      if (o.input) console.log(`      input:  ${preview(o.input, 600)}`);
      if (o.output) console.log(`      output: ${preview(o.output, 400)}`);
    }
  }
}
main().catch(console.error);
