import type { RetrievedProduct, EscalationReason } from '../rag/types';

// What every capability returns to the router.
// Five actions: answer / clarify / escalate / silent (kill-switch) / (none — means "not me, keep routing").
// Capabilities that can't handle a message return null; the router moves on to the next capability.
export type CapabilityResult =
  | {
      action: 'answer';
      text: string;
      products: RetrievedProduct[];
      capability: string;
      metadata?: Record<string, unknown>;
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
