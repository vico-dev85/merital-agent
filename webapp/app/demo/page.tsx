'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { CapabilityResult } from '@/lib/capabilities/types';
import type { RetrievedProduct } from '@/lib/rag/types';

interface UIMessage {
  role: 'user' | 'bot';
  content: string;
  result?: CapabilityResult;
  timestamp: number;
}

const MERITAL_BASE_URL = 'https://www.merital.co.il';
const CHAT_ID_KEY = 'merital_demo_chat_id';

function buildProductUrl(permalink: string | null): string {
  if (!permalink) return MERITAL_BASE_URL;
  return `${MERITAL_BASE_URL}/p/${permalink}`;
}

function formatPrice(retail: number | null, sell: number | null): string | null {
  const effective = sell && sell > 0 ? sell : retail;
  if (!effective) return null;
  return `₪${Math.round(effective).toLocaleString('he-IL')}`;
}

export default function DemoPage() {
  const [chatId, setChatId] = useState<string>('');
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Auto-reset stale chat_ids on page mount. If the stored chat_id is older
    // than 1 hour, discard it and generate a fresh one. Prevents state from
    // earlier test sessions from leaking into new conversations. Catches the
    // case where you close the tab, come back later, and the linked_product_skus
    // from last time still pollute the first turn of your "fresh" session.
    const CHAT_TTL_MS = 60 * 60 * 1000; // 1 hour
    const now = Date.now();
    const id = localStorage.getItem(CHAT_ID_KEY);
    const savedAt = parseInt(localStorage.getItem(`${CHAT_ID_KEY}_ts`) || '0', 10);
    const stale = !id || !savedAt || now - savedAt > CHAT_TTL_MS;
    if (stale) {
      const fresh = `demo-${crypto.randomUUID()}`;
      localStorage.setItem(CHAT_ID_KEY, fresh);
      localStorage.setItem(`${CHAT_ID_KEY}_ts`, String(now));
      setChatId(fresh);
    } else {
      setChatId(id);
    }
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading || !chatId) return;

    setInput('');
    setError(null);

    const userMessage: UIMessage = {
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message: text }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errBody.error || `HTTP ${response.status}`);
      }

      const data = (await response.json()) as { result: CapabilityResult };
      const result = data.result;

      if (result.action !== 'silent') {
        setMessages((prev) => [
          ...prev,
          {
            role: 'bot',
            content: result.text,
            result,
            timestamp: Date.now(),
          },
        ]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'unknown error');
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function handleReset() {
    const id = `demo-${crypto.randomUUID()}`;
    localStorage.setItem(CHAT_ID_KEY, id);
    localStorage.setItem(`${CHAT_ID_KEY}_ts`, String(Date.now()));
    setChatId(id);
    setMessages([]);
    setError(null);
  }

  return (
    <div dir="rtl" lang="he" className="min-h-dvh flex flex-col bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">מריטל — עוזר וירטואלי</h1>
            <p className="text-xs text-gray-500">דמו פנימי · סינון וטיפול במים</p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs text-gray-500 hover:text-gray-800 underline underline-offset-2"
          >
            שיחה חדשה
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-4 py-4 space-y-4">
          {messages.length === 0 && !loading && (
            <div className="text-center text-gray-400 text-sm py-16 px-4">
              שלום! שאל אותי על מוצרי סינון, פילטרים, אוסמוזה, או חלקי חילוף לתמי 4.
              <br />
              לדוגמה: &ldquo;יש לכם פילטר לתמי 4 פמילי?&rdquo;
            </div>
          )}

          {messages.map((msg, i) => (
            <MessageBubble key={`${msg.timestamp}-${i}`} message={msg} />
          ))}

          {loading && (
            <div className="flex justify-end">
              <div className="bg-white border border-gray-200 rounded-2xl px-4 py-2 text-sm text-gray-400">
                ...חושב
              </div>
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 text-sm">
              שגיאה: {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </main>

      <form onSubmit={handleSend} className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-2xl px-4 py-3 flex gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="כתוב שאלה..."
            disabled={loading || !chatId}
            className="flex-1 rounded-full border border-gray-300 px-4 py-2 text-base focus:border-blue-500 focus:outline-none disabled:bg-gray-100"
            autoFocus
          />
          <button
            type="submit"
            disabled={loading || !input.trim() || !chatId}
            className="rounded-full bg-blue-600 px-5 py-2 text-white font-medium hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
          >
            שלח
          </button>
        </div>
      </form>
    </div>
  );
}

function MessageBubble({ message }: { message: UIMessage }) {
  const isUser = message.role === 'user';
  const result = message.result;

  return (
    <div className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
      <div className={`max-w-[88%] ${isUser ? '' : 'w-full max-w-[88%]'}`}>
        <div
          className={`rounded-2xl px-4 py-2 ${
            isUser
              ? 'bg-blue-600 text-white'
              : 'bg-white border border-gray-200 text-gray-900'
          }`}
        >
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
        </div>

        {!isUser && result?.action === 'answer' && result.products.length > 0 && (
          <div className="mt-2 space-y-2">
            {result.products.map((p) => (
              <ProductCard key={p.sku} product={p} />
            ))}
          </div>
        )}

        {!isUser && result?.action === 'escalate' && (
          <div className="mt-1 text-xs text-amber-600">
            הועבר לבעל החנות · {result.reason}
          </div>
        )}
      </div>
    </div>
  );
}

function ProductCard({ product }: { product: RetrievedProduct }) {
  const url = buildProductUrl(product.permalink_url);
  const price = formatPrice(product.retail_price, product.sell_price);
  const image = product.image_urls?.[0];

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="block bg-white border border-gray-200 rounded-xl overflow-hidden hover:border-gray-300 hover:shadow-sm transition-all"
    >
      <div className="flex gap-3 p-3">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={product.title}
            className="w-16 h-16 object-cover rounded-lg bg-gray-50 flex-shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-medium text-gray-900 line-clamp-2">{product.title}</h3>
          <div className="flex items-center gap-2 mt-1">
            {price && <p className="text-sm font-semibold text-gray-900">{price}</p>}
            {product.stock !== null && product.stock > 0 && (
              <p className="text-xs text-green-600">· במלאי</p>
            )}
          </div>
        </div>
      </div>
    </a>
  );
}
