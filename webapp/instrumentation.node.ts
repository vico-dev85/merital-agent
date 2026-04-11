import { NodeSDK } from '@opentelemetry/sdk-node';
import { LangfuseSpanProcessor } from '@langfuse/otel';

if (process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY) {
  const sdk = new NodeSDK({
    spanProcessors: [
      new LangfuseSpanProcessor({
        publicKey: process.env.LANGFUSE_PUBLIC_KEY,
        secretKey: process.env.LANGFUSE_SECRET_KEY,
        baseUrl: process.env.LANGFUSE_HOST ?? 'https://cloud.langfuse.com',
      }),
    ],
  });
  sdk.start();
  console.log('[instrumentation] Langfuse OpenTelemetry exporter started');
} else {
  console.warn('[instrumentation] LANGFUSE_* env vars not set — agent traces will NOT be exported');
}
