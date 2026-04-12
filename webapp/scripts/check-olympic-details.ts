import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
import { createServiceClient } from '../lib/supabase/server';
(async () => {
  const s = createServiceClient();
  const { data } = await s.from('merital_products').select('sku,title,one_line_he,sell_price,retail_price,description_plain').eq('sku','RATB1RH1X5').maybeSingle();
  console.log('title:', data?.title);
  console.log('one_line_he:', data?.one_line_he);
  console.log('sell_price:', data?.sell_price);
  console.log('retail_price:', data?.retail_price);
  console.log('desc (first 300):', data?.description_plain?.slice(0,300));
  process.exit(0);
})();
