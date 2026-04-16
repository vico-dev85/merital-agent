import fs from 'node:fs';

const f = 'C:\\Users\\User\\Downloads\\trace-09f3ac1c3bf42f4f696ddab6125edc81.json';
const d = JSON.parse(fs.readFileSync(f, 'utf-8')) as any;

const trace = d.trace ?? d;
console.log('=== TRACE ===');
console.log('name:', trace.name);
console.log('sessionId:', trace.sessionId);
console.log('userId:', trace.userId);
console.log('input preview:', typeof trace.input === 'string' ? trace.input.slice(0, 400) : JSON.stringify(trace.input).slice(0, 400));
console.log('output preview:', typeof trace.output === 'string' ? trace.output.slice(0, 400) : JSON.stringify(trace.output).slice(0, 400));

const obs = d.observations ?? [];
console.log(`\nobservations: ${obs.length}`);

let totalInput = 0;
let totalCached = 0;
let totalOutput = 0;
for (const o of obs) {
  const usage = o.usageDetails ?? {};
  totalInput += usage.input ?? 0;
  totalCached += usage.input_cached_tokens ?? 0;
  totalOutput += usage.output ?? 0;
  console.log(`  ${o.type} ${o.name}: input=${usage.input ?? 0} cached=${usage.input_cached_tokens ?? 0} output=${usage.output ?? 0}`);
  if (o.toolCallNames?.length > 0) console.log(`    toolCalls: ${o.toolCallNames.join(', ')}`);
}
console.log(`\nTOTAL: input=${totalInput}, cached=${totalCached}, output=${totalOutput}`);
