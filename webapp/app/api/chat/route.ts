import type { NextRequest } from 'next/server';
import { route } from '@/lib/router';
import { loadConversation, saveConversationTurn } from '@/lib/conversation/state';
import type { Channel } from '@/lib/conversation/state';
import { initLangfuse } from '@/lib/telemetry/langfuse-init';

// Initialize Langfuse OTel SDK on cold start. The init is idempotent — it
// uses an internal sdkStarted flag so subsequent calls are no-ops. Required
// so demo traffic produces traces in Langfuse the same way the WhatsApp
// poller does.
initLangfuse();

interface ChatRequestBody {
  chat_id?: unknown;
  message?: unknown;
  channel?: unknown;
}

export async function POST(request: NextRequest) {
  let body: ChatRequestBody;
  try {
    body = (await request.json()) as ChatRequestBody;
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 });
  }

  const chat_id = typeof body.chat_id === 'string' ? body.chat_id.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const channel: Channel =
    body.channel === 'whatsapp' ? 'whatsapp' : 'demo';

  if (!chat_id) {
    return Response.json({ error: 'chat_id required' }, { status: 400 });
  }
  if (!message) {
    return Response.json({ error: 'message required' }, { status: 400 });
  }
  if (message.length > 2000) {
    return Response.json({ error: 'message too long' }, { status: 400 });
  }

  try {
    const context = await loadConversation(chat_id, channel);
    const result = await route(message, context);
    await saveConversationTurn(context, message, result);
    return Response.json({ result });
  } catch (err) {
    console.error('[/api/chat]', err);
    return Response.json(
      { error: err instanceof Error ? err.message : 'unknown error' },
      { status: 500 }
    );
  }
}
