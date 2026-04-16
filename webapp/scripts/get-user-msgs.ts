import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());

const auth = Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString('base64');

async function main() {
  const ids = process.argv.slice(2);
  for (const id of ids) {
    let t: any;
    try {
      const r = await fetch(`https://cloud.langfuse.com/api/public/traces/${id}`, {
        headers: { Authorization: `Basic ${auth}` },
      });
      const txt = await r.text();
      try { t = JSON.parse(txt); }
      catch { console.log(`${id.slice(0,8)} | <unparseable response>`); continue; }
    } catch (err) {
      console.log(`${id.slice(0,8)} | ERROR: ${(err as Error).message}`);
      continue;
    }
    let userMsg = '';
    let toolUsed = '';
    let inToks = 0;
    let handler = '';

    for (const o of (t.observations || [])) {
      if (o.type === 'TOOL') toolUsed = o.name;
      if (o.type === 'GENERATION') {
        const u = o.usageDetails || {};
        inToks += (u.input || 0) + (u.input_cached_tokens || 0);
        if (o.name?.includes('policy-handler')) handler = 'policy';
        else if (o.name?.includes('product-new')) handler = 'product_new';
        else if (o.name?.includes('product-followup')) handler = 'product_followup';
        else if (o.name?.includes('merital-agent')) handler = 'LEGACY';
      }
      if (o.input && typeof o.input === 'object') {
        const msgs = (o.input as any).messages;
        if (Array.isArray(msgs)) {
          const lastUser = msgs.filter((m: any) => m.role === 'user').pop();
          if (lastUser?.content) {
            userMsg = typeof lastUser.content === 'string' ? lastUser.content : JSON.stringify(lastUser.content);
            if (!userMsg && Array.isArray(lastUser.content)) {
              userMsg = lastUser.content.map((c: any) => c.text).join(' ');
            }
            break;
          }
        }
      }
    }

    console.log(`${id.slice(0,8)} | ${handler.padEnd(15)} | ${String(inToks).padStart(5)} toks | ${toolUsed.padEnd(25)} | ${userMsg.slice(0,150)}`);
  }
}
main().catch(console.error);
