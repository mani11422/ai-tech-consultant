import type Anthropic from '@anthropic-ai/sdk';
import AnthropicSdk from '@anthropic-ai/sdk';
import type { Logger } from 'pino';
import { z } from 'zod';

import { InvalidModelOutput, LLMUnavailable, ModelRefused, SpendCapReached } from '../errors.js';
import type { Settings } from '../settings.js';
import { AnthropicProvider } from './anthropicProvider.js';
import { isoNow, Ledger, type CallRecord } from './ledger.js';
import { noUsage, Pricing, type Usage } from './pricing.js';
import { promptRef, type Prompt } from './prompts.js';
import {
  TransientProviderError,
  type JsonSchema,
  type Provider,
  type ProviderRequest,
  type ProviderResponse,
} from './provider.js';
import { StubProvider } from './stub.js';

const SERVICE = 'inbox';
const TOOL_NAME = 'submit';

export type Tier = 'main' | 'fast';

export interface Completion<T> {
  output: T;
  record: CallRecord;
}

export interface StructuredRequest<S extends z.ZodType> {
  prompt: Prompt;
  tier: Tier;
  content: string | Anthropic.ContentBlockParam[];
  schema: S;
  maxTokens: number;
}

type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class LLMClient {
  constructor(
    private readonly settings: Settings,
    private readonly provider: Provider,
    private readonly ledger: Ledger,
    private readonly pricing: Pricing,
    private readonly logger: Logger,
    private readonly sleep: Sleep = realSleep,
  ) {}

  get providerName(): string {
    return this.provider.name;
  }

  async structured<S extends z.ZodType>(
    req: StructuredRequest<S>,
  ): Promise<Completion<z.infer<S>>> {
    this.checkSpendCap();
    const ref = promptRef(req.prompt);
    const request: ProviderRequest = {
      model: req.tier === 'main' ? this.settings.LLM_MODEL_MAIN : this.settings.LLM_MODEL_FAST,
      effort: req.tier === 'main' ? this.settings.LLM_EFFORT_MAIN : this.settings.LLM_EFFORT_FAST,
      system: req.prompt.text,
      tool: {
        name: TOOL_NAME,
        description: `Submit the result for ${req.prompt.name}.`,
        inputSchema: strictSchema(req.schema),
      },
      content:
        typeof req.content === 'string' ? [{ type: 'text', text: req.content }] : req.content,
      maxTokens: req.maxTokens,
      promptRef: ref,
    };

    const attempts = this.settings.INBOX_LLM_MAX_ATTEMPTS;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const started = performance.now();
      let response: ProviderResponse;
      try {
        response = await this.provider.call(request);
      } catch (error) {
        if (!(error instanceof TransientProviderError)) throw error;
        this.record(request, attempt, 'transient_error', noUsage, started, null);
        this.logger.warn({ prompt: ref, attempt, error: error.message }, 'llm_transient_error');
        if (attempt === attempts) throw new LLMUnavailable(`${ref}: ${error.message}`);
        await this.sleep(this.backoffMs(attempt));
        continue;
      }

      if (response.stopReason === 'refusal') {
        this.record(request, attempt, 'refusal', response.usage, started, response);
        throw new ModelRefused(`${ref} was refused by the model`);
      }

      const parsed =
        response.stopReason === 'max_tokens' ? undefined : req.schema.safeParse(response.toolInput);
      if (!parsed?.success) {
        this.record(request, attempt, 'invalid_output', response.usage, started, response);
        this.logger.warn({ prompt: ref, attempt }, 'llm_invalid_output');
        if (attempt < attempts) await this.sleep(this.backoffMs(attempt));
        continue;
      }

      const record = this.record(request, attempt, 'ok', response.usage, started, response);
      return { output: parsed.data, record };
    }
    throw new InvalidModelOutput(`${ref}: no valid output after ${String(attempts)} attempts`);
  }

  private checkSpendCap(): void {
    if (this.provider.name === 'stub') return;
    const spent = this.ledger.spentOn(new Date());
    const cap = this.settings.DAILY_LLM_SPEND_CAP_USD;
    if (spent >= cap) {
      throw new SpendCapReached(
        `daily LLM spend $${spent.toFixed(2)} reached cap $${cap.toFixed(2)}`,
      );
    }
  }

  private record(
    request: ProviderRequest,
    attempt: number,
    outcome: string,
    usage: Usage,
    started: number,
    response: ProviderResponse | null,
  ): CallRecord {
    const costUsd = this.provider.name === 'stub' ? 0 : this.pricing.costUsd(request.model, usage);
    const record: CallRecord = {
      ts: isoNow(),
      service: SERVICE,
      provider: this.provider.name,
      model: request.model,
      prompt: request.promptRef,
      attempt,
      outcome,
      ...usage,
      costUsd,
      latencyMs: Math.round(performance.now() - started),
      requestId: response?.requestId ?? null,
    };
    this.ledger.record(record);
    this.logger.info(
      {
        prompt: record.prompt,
        model: record.model,
        outcome,
        attempt,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
        cacheReadTokens: record.cacheReadTokens,
        costUsd: record.costUsd,
        latencyMs: record.latencyMs,
      },
      'llm_call',
    );
    return record;
  }

  private backoffMs(attempt: number): number {
    const base = this.settings.INBOX_LLM_BACKOFF_BASE_MS * 2 ** (attempt - 1);
    return Math.min(base, this.settings.INBOX_LLM_BACKOFF_MAX_MS) * (0.5 + Math.random() * 0.5);
  }
}

/** JSON schema with additionalProperties: false on every object, as strict tools require. */
export function strictSchema(schema: z.ZodType): JsonSchema {
  const json = z.toJSONSchema(schema) as JsonSchema;
  delete json.$schema;
  const close = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(close);
      return;
    }
    if (node === null || typeof node !== 'object') return;
    const record = node as Record<string, unknown>;
    if (record.type === 'object') record.additionalProperties = false;
    Object.values(record).forEach(close);
  };
  close(json);
  return json;
}

export function createLLMClient(settings: Settings, logger: Logger): LLMClient {
  const provider =
    settings.LLM_PROVIDER === 'anthropic'
      ? new AnthropicProvider(
          new AnthropicSdk({
            apiKey: settings.ANTHROPIC_API_KEY,
            maxRetries: 0, // retries happen in LLMClient so every attempt is recorded
            timeout: settings.INBOX_LLM_TIMEOUT_MS,
          }),
        )
      : new StubProvider();
  return new LLMClient(
    settings,
    provider,
    new Ledger(settings.LLM_LEDGER_PATH),
    Pricing.load(settings.INBOX_PRICING_PATH),
    logger,
  );
}
