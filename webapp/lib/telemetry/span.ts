/**
 * Helper for creating Langfuse-visible OTel spans inside deterministic handlers.
 *
 * The Vercel AI SDK auto-instruments LLM calls (generateText / generateObject),
 * but our cheap handlers (guide, product-followup, parts of product-new) don't
 * make LLM calls — so by default they leave NO trace in Langfuse, even though
 * they're handling real customer turns.
 *
 * `withHandlerSpan` wraps a handler invocation in a manual span tagged with
 * the same Langfuse attributes (`langfuse.session.id`, `langfuse.user.id`)
 * so traces group by chat the same way LLM calls do.
 *
 * Usage:
 *   return withHandlerSpan('handler:guide', { chatId, customerName, message }, async (span) => {
 *     // ... handler logic ...
 *     span.setAttribute('handler.matched_id', entry.id);
 *     span.setAttribute('handler.url', entry.url);
 *     return result;
 *   });
 */

import { trace, type Span, SpanStatusCode } from '@opentelemetry/api';

const tracer = trace.getTracer('merital-handlers');

export type HandlerSpanContext = {
  chatId: string;
  customerName: string | null;
  message: string;
};

export async function withHandlerSpan<T>(
  name: string,
  ctx: HandlerSpanContext,
  fn: (span: Span) => Promise<T>
): Promise<T> {
  return tracer.startActiveSpan(name, async (span) => {
    try {
      // Langfuse-recognized attributes for session/user grouping
      span.setAttribute('langfuse.session.id', ctx.chatId);
      span.setAttribute('langfuse.user.id', ctx.customerName ?? ctx.chatId);

      // Useful display attributes — Langfuse renders these in the trace UI
      span.setAttribute('langfuse.observation.input', ctx.message.slice(0, 500));
      span.setAttribute('handler.message_length', ctx.message.length);

      const result = await fn(span);

      // If the handler returned a string text, expose it as output
      const maybeText = (result as unknown as { text?: unknown })?.text;
      if (typeof maybeText === 'string') {
        span.setAttribute('langfuse.observation.output', maybeText.slice(0, 500));
      }

      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (err) {
      span.recordException(err as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
      throw err;
    } finally {
      span.end();
    }
  });
}
