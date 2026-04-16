import type { RetrievedProduct, EscalationReason } from '../rag/types';

// What every capability returns to the router.
// Five actions: answer / clarify / escalate / silent (kill-switch) / (none — means "not me, keep routing").
// Capabilities that can't handle a message return null; the router moves on to the next capability.
export type CapabilityResult =
  | {
      action: 'answer';
      text: string;
      products: RetrievedProduct[];
      // Provisional active product — set when the agent searched successfully but
      // didn't emit an explicit link token (e.g., asked a narrowing question instead
      // of committing). Used by state.ts to populate active_product_sku so that
      // follow-up turns ("how much?") can still recall the product.
      // Does NOT appear as a rendered card in the UI.
      provisionalActiveProductSku?: string | null;
      capability: string;
      metadata?: Record<string, unknown>;
      /** Follow-up messages to send after the main reply with delays (link card + "I'm here"). */
      followupMessages?: Array<{ text: string; delayMs: number }>;
    }
  | {
      action: 'clarify';
      text: string;
      capability: string;
      metadata?: Record<string, unknown>;
    }
  | {
      action: 'escalate';
      text: string;
      reason: EscalationReason;
      capability: string;
      metadata?: Record<string, unknown>;
    }
  | {
      action: 'silent';
      reason: string;
    };
