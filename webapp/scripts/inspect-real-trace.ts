import fs from 'node:fs';
import path from 'node:path';

const files = [
  'C:\\Users\\User\\Downloads\\trace-0ce5a94684fc65b30de1010b7264cff6.json',
  'C:\\Users\\User\\Downloads\\trace-bc93d928498b3f0964b8d723bc828523 (1).json',
];

for (const f of files) {
  if (!fs.existsSync(f)) {
    console.log(`NOT FOUND: ${f}`);
    continue;
  }
  const d = JSON.parse(fs.readFileSync(f, 'utf-8')) as any;
  console.log(`\n${'='.repeat(60)}`);
  console.log(`FILE: ${path.basename(f)}`);
  console.log('='.repeat(60));

  const trace = d.trace ?? d;
  console.log('trace.name:', trace.name);
  console.log('trace.sessionId:', trace.sessionId);
  console.log('trace.userId:', trace.userId);
  console.log('trace.input:', typeof trace.input === 'string' ? trace.input.slice(0, 200) : JSON.stringify(trace.input ?? {}).slice(0, 200));
  console.log('trace.output:', typeof trace.output === 'string' ? trace.output.slice(0, 300) : JSON.stringify(trace.output ?? {}).slice(0, 300));
  console.log('trace.metadata:', JSON.stringify(trace.metadata ?? {}).slice(0, 300));

  const obs = d.observations ?? [];
  console.log(`\nobservations: ${obs.length}`);
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    console.log(`\n  [${i}] ${o.type} — ${o.name}`);
    console.log(`    usage: ${JSON.stringify(o.usageDetails ?? {})}`);
    console.log(`    toolCallNames: ${JSON.stringify(o.toolCallNames ?? [])}`);
    if (o.toolCalls) {
      const tc = typeof o.toolCalls === 'string' ? JSON.parse(o.toolCalls) : o.toolCalls;
      if (Array.isArray(tc)) {
        tc.forEach((call: any, idx: number) => {
          console.log(`    toolCall[${idx}]: ${call.name ?? call.toolName ?? 'unknown'}`);
          const args = call.input ?? call.arguments ?? call.args;
          if (args) console.log(`      args: ${(typeof args === 'string' ? args : JSON.stringify(args)).slice(0, 200)}`);
        });
      }
    }
    if (o.metadata) {
      const meta = typeof o.metadata === 'string' ? JSON.parse(o.metadata) : o.metadata;
      console.log(`    metadata keys: ${Object.keys(meta).join(', ')}`);
    }
  }
}
