/**
 * Langfuse OpenTelemetry initialization.
 *
 * This file MUST be imported before any agent runs so traces flow to Langfuse.
 * Import it at the top of the WhatsApp poller and any test scripts.
 *
 * Requires env vars:
 *   LANGFUSE_PUBLIC_KEY
 *   LANGFUSE_SECRET_KEY
 *   LANGFUSE_HOST (optional, defaults to https://cloud.langfuse.com)
 */

import { NodeSDK } from '@opentelemetry/sdk-node';
import { LangfuseSpanProcessor } from '@langfuse/otel';

let sdkStarted = false;
let sdkInstance: NodeSDK | null = null;

export function initLangfuse() {
  if (sdkStarted) return;

  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  const baseUrl = process.env.LANGFUSE_HOST ?? 'https://cloud.langfuse.com';

  if (!publicKey || !secretKey) {
    console.warn('[langfuse] Missing env vars — tracing disabled');
    return;
  }

  sdkInstance = new NodeSDK({
    spanProcessors: [
      new LangfuseSpanProcessor({
        publicKey,
        secretKey,
        baseUrl,
        environment: process.env.NODE_ENV ?? 'development',
      }),
    ],
  });

  sdkInstance.start();
  sdkStarted = true;
  console.log(`[langfuse] ✅ tracing enabled → ${baseUrl}`);

  // Graceful shutdown — flush traces before process exits
  process.on('SIGINT', async () => {
    console.log('[langfuse] flushing traces...');
    await sdkInstance?.shutdown();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await sdkInstance?.shutdown();
    process.exit(0);
  });
}

export async function flushLangfuse() {
  if (sdkInstance) {
    await sdkInstance.shutdown();
    sdkStarted = false;
    sdkInstance = null;
  }
}
