import { generateText, stepCountIs, type ToolSet } from 'ai';
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { buildTools, type ToolExecutionContext } from './tools';
import type {
  StoreConfig,
  AgentTrace,
  ConversationTurn,
  RunAgentResult,
  AgentStep,
} from './types';

const MAX_STEPS = 6;

type LanguageModel = ReturnType<typeof openai> | ReturnType<typeof anthropic>;

function resolveModel(): LanguageModel {
  const id = process.env.MODEL_ID ?? 'openai/gpt-4o-mini';
  const [provider, ...rest] = id.split('/');
  const model = rest.join('/');
  if (provider === 'openai') return openai(model);
  if (provider === 'anthropic') return anthropic(model);
  throw new Error(`Unknown model provider in MODEL_ID="${id}". Use "openai/..." or "anthropic/...".`);
}

export async function runAgent(params: {
  message: string;
  history: ConversationTurn[];
  activeProductSku: string | null;
  linkedProductSkus: string[];
  config: StoreConfig;
  systemPrompt: string;
  activeFamilyId?: string | null;
  chatId?: string;
  customerName?: string | null;
}): Promise<RunAgentResult> {
  const started = Date.now();

  const execState: ToolExecutionContext = {
    priorQueryEmbeddings: new Map(),
    queriesTriedThisTurn: [],
    activeFamilyId: params.activeFamilyId,
  };

  const tools = buildTools(params.config, execState) as unknown as ToolSet;

  const result = await generateText({
    model: resolveModel(),
    system: params.systemPrompt,
    messages: [
      ...params.history.map((h) => ({ role: h.role, content: h.content })),
      { role: 'user' as const, content: params.message },
    ],
    tools,
    stopWhen: stepCountIs(MAX_STEPS),
    experimental_telemetry: {
      isEnabled: true,
      recordInputs: true,
      recordOutputs: true,
      functionId: `${params.config.id}-agent`,
      metadata: {
        tenantId: params.config.id,
        activeProductSku: params.activeProductSku ?? 'none',
        linkedCount: params.linkedProductSkus.length,
        activeFamilyId: params.activeFamilyId ?? 'none',
        // Langfuse OTel attributes — MUST use these exact dotted keys
        // so LangfuseSpanProcessor recognizes them for session/user grouping.
        'langfuse.session.id': params.chatId ?? 'unknown',
        'langfuse.user.id': params.customerName ?? params.chatId ?? 'anonymous',
      },
    },
  });

  const steps = extractSteps(result);
  const escalationInfo = findEscalation(result);
  const topSearchResultSku = findTopSearchResult(result);
  const trace: AgentTrace = {
    steps,
    totalTokens: result.usage?.totalTokens ?? 0,
    totalDurationMs: Date.now() - started,
    flags: {
      duplicate_query: steps.some(
        (s) =>
          s.kind === 'tool_call' &&
          s.result.ok &&
          (s.result.data as { status?: string })?.status === 'near_duplicate_of_prior'
      ),
      no_results: steps.some(
        (s) =>
          s.kind === 'tool_call' &&
          s.result.ok &&
          (s.result.data as { status?: string })?.status === 'no_results'
      ),
      stopped_at_max_steps: steps.filter((s) => s.kind === 'tool_call').length >= MAX_STEPS,
      answered_without_search: !steps.some(
        (s) => s.kind === 'tool_call' && s.name === 'search_products'
      ),
      escalated: !!escalationInfo,
    },
    linkTokensFound: [],
    linkTokensInvalid: [],
  };

  return {
    text: result.text,
    trace,
    escalated: !!escalationInfo,
    escalationReason: escalationInfo?.reason,
    escalationSummary: escalationInfo?.summary,
    topSearchResultSku,
  };
}

function findTopSearchResult(
  result: Awaited<ReturnType<typeof generateText>>
): string | null {
  // Find the latest successful search_products call with a top result.
  // Used to set "provisional active product" even if the agent didn't emit a link token.
  for (const step of (result.steps ?? []).slice().reverse()) {
    const toolCalls = (step as { toolCalls?: Array<{ toolName?: string }> }).toolCalls ?? [];
    const toolResults = (step as { toolResults?: Array<{ result?: unknown }> }).toolResults ?? [];
    for (let i = 0; i < toolCalls.length; i++) {
      if (toolCalls[i].toolName !== 'search_products') continue;
      const raw = toolResults[i] as { result?: unknown; output?: unknown } | undefined;
      const res = (raw?.output ?? raw?.result) as { status?: string; results?: Array<{ id: string; score?: number }> } | undefined;
      if (res?.status !== 'ok' || !res.results || res.results.length === 0) continue;
      // Return the highest-scored result (results are already sorted by rerank score)
      return res.results[0].id;
    }
  }
  return null;
}

function extractSteps(result: Awaited<ReturnType<typeof generateText>>): AgentStep[] {
  const steps: AgentStep[] = [];
  for (const step of result.steps ?? []) {
    const toolCalls = (step as { toolCalls?: unknown[] }).toolCalls ?? [];
    const toolResults = (step as { toolResults?: unknown[] }).toolResults ?? [];
    for (let i = 0; i < toolCalls.length; i++) {
      const call = toolCalls[i] as { toolName?: string; args?: unknown };
      const resolved = toolResults[i] as { result?: unknown; output?: unknown } | undefined;
      const toolOutput = resolved?.output ?? resolved?.result;
      steps.push({
        kind: 'tool_call',
        name: call.toolName ?? 'unknown',
        args: call.args,
        result: toolOutput !== undefined && toolOutput !== null
          ? ({ ok: true, data: toolOutput } as const)
          : ({ ok: false, error: 'no_result' } as const),
        durationMs: 0,
      });
    }
  }
  if (result.text) {
    steps.push({ kind: 'final_text', text: result.text });
  }
  return steps;
}

function findEscalation(
  result: Awaited<ReturnType<typeof generateText>>
): { reason: string; summary: string } | null {
  for (const step of result.steps ?? []) {
    const toolCalls = (step as { toolCalls?: Array<{ toolName?: string; args?: { reason?: string; summary?: string } }> }).toolCalls ?? [];
    for (const call of toolCalls) {
      if (call.toolName === 'escalate_to_human' && call.args) {
        return {
          reason: call.args.reason ?? 'unknown',
          summary: call.args.summary ?? '',
        };
      }
    }
  }
  return null;
}
