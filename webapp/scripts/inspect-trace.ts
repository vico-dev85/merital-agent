import fs from 'node:fs';
import path from 'node:path';

const files = [
  'C:\\Users\\User\\Downloads\\trace-16dfefe80d763c091e52600ba2861b63.json',
  'C:\\Users\\User\\Downloads\\trace-bc93d928498b3f0964b8d723bc828523.json',
];

for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f, 'utf-8')) as any;
  console.log(`\n=== ${path.basename(f)} ===`);
  console.log('top keys:', Object.keys(d).join(', '));
  console.log('name:', d.name);
  console.log('sessionId:', d.sessionId);
  console.log('userId:', d.userId);
  console.log('totalCost:', d.totalCost, 'USD');
  console.log('latency:', d.latency, 'ms');
  console.log('observations:', (d.observations || []).length);

  const obs = d.observations || [];
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    console.log(`\n  [${i}] type=${o.type} name=${o.name ?? ''}`);
    console.log(`    keys: ${Object.keys(o).join(', ')}`);
    if (o.usageDetails || o.usage) {
      console.log(`    usage: ${JSON.stringify(o.usageDetails ?? o.usage)}`);
    }
    if (o.input) {
      const inp = typeof o.input === 'string' ? o.input : JSON.stringify(o.input);
      console.log(`    input total len: ${inp.length} chars`);
      if (typeof o.input === 'object') {
        console.log(`    input keys: ${Object.keys(o.input).join(', ')}`);
        if (o.input.prompt) {
          const p = Array.isArray(o.input.prompt) ? o.input.prompt : [o.input.prompt];
          p.forEach((m: any, idx: number) => {
            const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
            console.log(`      prompt[${idx}] role=${m.role} len=${content.length}`);
          });
        }
        if (o.input.messages) {
          o.input.messages.forEach((m: any, idx: number) => {
            const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
            console.log(`      msg[${idx}] role=${m.role} len=${content.length}`);
          });
        }
      }
    }
  }

  // Count total input tokens across all observations
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  for (const o of obs) {
    totalInputTokens += o.usage?.promptTokens ?? o.usage?.input ?? 0;
    totalOutputTokens += o.usage?.completionTokens ?? o.usage?.output ?? 0;
  }
  console.log(`\n  TOTAL: input=${totalInputTokens} tokens, output=${totalOutputTokens} tokens`);
}
