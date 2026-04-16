function endpoint(method: string): string {
  const apiUrl = process.env.GREENAPI_API_URL;
  const id = process.env.GREENAPI_INSTANCE_ID;
  const token = process.env.GREENAPI_API_TOKEN;
  if (!apiUrl || !id || !token) {
    throw new Error('Missing GREENAPI env vars. Set GREENAPI_API_URL, GREENAPI_INSTANCE_ID, GREENAPI_API_TOKEN in .env.local');
  }
  return `${apiUrl}/waInstance${id}/${method}/${token}`;
}

export async function sendMessage(chatId: string, text: string): Promise<string | null> {
  const res = await fetch(endpoint('sendMessage'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatId, message: text }),
  });
  if (!res.ok) {
    console.error('[greenapi] sendMessage failed:', res.status, await res.text());
    return null;
  }
  const data = await res.json();
  return data.idMessage ?? null;
}

export type GreenApiNotification = {
  receiptId: number;
  body: {
    typeWebhook: string;
    instanceData?: { idInstance: number; wid: string };
    timestamp: number;
    idMessage?: string;
    senderData?: {
      chatId: string;
      sender: string;
      chatName?: string;
      senderName?: string;
      senderContactName?: string;
    };
    messageData?: {
      typeMessage: string;
      textMessageData?: { textMessage: string };
      extendedTextMessageData?: { text: string };
    };
  };
};

export async function receiveNotification(): Promise<GreenApiNotification | null> {
  const res = await fetch(endpoint('receiveNotification') + '?receiveTimeout=5');
  if (!res.ok) {
    console.error('[greenapi] receiveNotification failed:', res.status);
    return null;
  }
  const data = await res.json();
  if (!data || !data.receiptId) return null;
  return data as GreenApiNotification;
}

export async function deleteNotification(receiptId: number): Promise<boolean> {
  const res = await fetch(endpoint('deleteNotification') + `/${receiptId}`, {
    method: 'DELETE',
  });
  return res.ok;
}

export async function sendTyping(chatId: string): Promise<void> {
  try {
    await fetch(endpoint('sendTyping'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId }),
    });
  } catch {
    // non-critical — don't fail if typing indicator fails
  }
}

export async function markRead(chatId: string): Promise<void> {
  try {
    await fetch(endpoint('readChat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId }),
    });
  } catch {
    // non-critical
  }
}

export async function getInstanceState(): Promise<string> {
  const res = await fetch(endpoint('getStateInstance'));
  if (!res.ok) return 'unknown';
  const data = await res.json();
  return data.stateInstance ?? 'unknown';
}

export type GreenApiSettings = {
  incomingWebhook?: 'yes' | 'no';
  outgoingWebhook?: 'yes' | 'no';
  outgoingAPIMessageWebhook?: 'yes' | 'no';
  outgoingMessageWebhook?: 'yes' | 'no';
  stateWebhook?: 'yes' | 'no';
  deviceWebhook?: 'yes' | 'no';
  delaySendMessagesMilliseconds?: number;
  markIncomingMessagesReaded?: 'yes' | 'no';
  autoTyping?: number;
};

export async function getInstanceSettings(): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(endpoint('getSettings'));
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function setInstanceSettings(settings: GreenApiSettings): Promise<boolean> {
  try {
    const res = await fetch(endpoint('setSettings'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    if (!res.ok) {
      console.error('[greenapi] setSettings failed:', res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('[greenapi] setSettings error:', err);
    return false;
  }
}

// Detects the WhatsApp "Waiting for this message" placeholder text that appears
// when end-to-end encryption hasn't synced between the phone and GreenAPI.
// Also catches GreenAPI-specific decryption error codes in the message body.
export function isDecryptionError(text: string | null): boolean {
  if (!text) return false;
  return (
    /Waiting for this message/i.test(text) ||
    /\bSWE001\b|\bSWE003\b/i.test(text) ||
    /this message could not be decrypted/i.test(text) ||
    /ההודעה ממתינה/i.test(text)
  );
}

export function extractTextFromNotification(notif: GreenApiNotification): string | null {
  const md = notif.body.messageData;
  if (!md) return null;
  if (md.typeMessage === 'textMessage' && md.textMessageData?.textMessage) {
    return md.textMessageData.textMessage;
  }
  if (md.typeMessage === 'extendedTextMessage' && md.extendedTextMessageData?.text) {
    return md.extendedTextMessageData.text;
  }
  return null;
}
