import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import Anthropic from '@anthropic-ai/sdk';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  InvalidModelOutput,
  LLMUnavailable,
  ModelRefused,
  SpendCapReached,
  UnpricedModel,
} from '../src/errors.js';
import { AnthropicProvider } from '../src/llm/anthropicProvider.js';
import { createLLMClient, LLMClient } from '../src/llm/client.js';
import { isoNow, Ledger } from '../src/llm/ledger.js';
import { Pricing } from '../src/llm/pricing.js';
import type { Prompt } from '../src/llm/prompts.js';
import {
  TransientProviderError,
  type Provider,
  type ProviderResponse,
} from '../src/llm/provider.js';
import { loadSettings, type Settings } from '../src/settings.js';

const prompt: Prompt = {
  name: 'classify_email',
  version: 1,
  text: 'Classify. Call the submit tool.',
};
const Label = z.object({
  category: z.enum(['billing', 'setup', 'other']),
  reason: z.string(),
  confidence: z.number(),
});
const pricing = new Pricing(
  new Map([['claude-haiku-5-5', { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 }]]),
);
const silent = pino({ level: 'silent' });
const noSleep = () => Promise.resolve();

function settingsInTempDir(): Settings {
  const dir = mkdtempSync(path.join(tmpdir(), 'inbox-llm-'));
  return loadSettings({ LLM_LEDGER_PATH: path.join(dir, 'ledger.sqlite') });
}

const valid: ProviderResponse = {
  toolInput: { category: 'billing', reason: 'invoice', confidence: 0.9 },
  stopReason: 'tool_use',
  usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
  requestId: null,
};

class ScriptedProvider implements Provider {
  readonly name = 'anthropic';
  calls = 0;
  constructor(private readonly steps: (ProviderResponse | Error)[]) {}
  call(): Promise<ProviderResponse> {
    this.calls++;
    const step = this.steps.shift();
    if (!step) throw new Error('script exhausted');
    if (step instanceof Error) return Promise.reject(step);
    return Promise.resolve(step);
  }
}

function clientWith(settings: Settings, provider: Provider): LLMClient {
  return new LLMClient(
    settings,
    provider,
    new Ledger(settings.LLM_LEDGER_PATH),
    pricing,
    silent,
    noSleep,
  );
}

function ask(client: LLMClient) {
  return client.structured({
    prompt,
    tier: 'fast',
    content: 'How do I pay?',
    schema: Label,
    maxTokens: 256,
  });
}

describe('LLMClient', () => {
  it('stub returns schema-valid, marked, free output', async () => {
    const client = createLLMClient(settingsInTempDir(), silent);

    const { output, record } = await ask(client);

    expect(client.providerName).toBe('stub');
    expect(output.category).toBe('billing');
    expect(output.reason.startsWith('[stub]')).toBe(true);
    expect(record.costUsd).toBe(0);
  });

  it('stub is deterministic', async () => {
    const client = createLLMClient(settingsInTempDir(), silent);
    expect((await ask(client)).output).toEqual((await ask(client)).output);
  });

  it('retries transient errors then succeeds', async () => {
    const provider = new ScriptedProvider([
      new TransientProviderError('429'),
      new TransientProviderError('529'),
      valid,
    ]);

    expect((await ask(clientWith(settingsInTempDir(), provider))).output.category).toBe('billing');
    expect(provider.calls).toBe(3);
  });

  it('gives up after max attempts', async () => {
    const provider = new ScriptedProvider([1, 2, 3].map(() => new TransientProviderError('503')));

    await expect(ask(clientWith(settingsInTempDir(), provider))).rejects.toBeInstanceOf(
      LLMUnavailable,
    );
    expect(provider.calls).toBe(3);
  });

  it('retries invalid output and fails after max attempts', async () => {
    const missingTool = { ...valid, toolInput: undefined, stopReason: 'end_turn' };
    const wrongShape = { ...valid, toolInput: { category: 'nope' } };
    const truncated = { ...valid, stopReason: 'max_tokens' };

    await expect(
      ask(clientWith(settingsInTempDir(), new ScriptedProvider([missingTool, wrongShape, valid]))),
    ).resolves.toBeDefined();
    await expect(
      ask(clientWith(settingsInTempDir(), new ScriptedProvider([truncated, truncated, truncated]))),
    ).rejects.toBeInstanceOf(InvalidModelOutput);
  });

  it('does not retry a refusal', async () => {
    const provider = new ScriptedProvider([
      { ...valid, toolInput: undefined, stopReason: 'refusal' },
    ]);

    await expect(ask(clientWith(settingsInTempDir(), provider))).rejects.toBeInstanceOf(
      ModelRefused,
    );
    expect(provider.calls).toBe(1);
  });

  it('records cost for every attempt in the shared ledger', async () => {
    const settings = settingsInTempDir();
    const provider = new ScriptedProvider([
      { ...valid, toolInput: undefined, stopReason: 'end_turn' },
      valid,
    ]);

    await ask(clientWith(settings, provider));

    // Two attempts of 1000 input tokens at $1/M plus 100 output tokens at $5/M each.
    expect(new Ledger(settings.LLM_LEDGER_PATH).spentOn(new Date())).toBeCloseTo(0.003, 9);
  });

  it('refuses to call once the daily cap is reached by any service', async () => {
    const settings = settingsInTempDir();
    new Ledger(settings.LLM_LEDGER_PATH).record({
      ts: isoNow(),
      service: 'knowledge',
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
      prompt: 'answer.v1',
      attempt: 1,
      outcome: 'ok',
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 2,
      latencyMs: 0,
      requestId: null,
    });
    const provider = new ScriptedProvider([valid]);

    await expect(ask(clientWith(settings, provider))).rejects.toBeInstanceOf(SpendCapReached);
    expect(provider.calls).toBe(0);
  });
});

describe('Pricing', () => {
  it('refuses unpriced models and skips incomplete entries', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'inbox-pricing-'));
    const file = path.join(dir, 'pricing.json');
    writeFileSync(
      file,
      JSON.stringify({
        models: {
          a: { input: 1, output: 2, cache_read: 0.1, cache_write: 1.25 },
          b: { input: null, output: 2, cache_read: 0.1, cache_write: 1.25 },
        },
      }),
    );
    const loaded = Pricing.load(file);
    const usage = {
      inputTokens: 1_000_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    };

    expect(loaded.costUsd('a', usage)).toBe(1);
    expect(() => loaded.costUsd('b', usage)).toThrow(UnpricedModel);
  });
});

describe('AnthropicProvider', () => {
  function sdkReturning(status: number, body: unknown, sent: unknown[]): Anthropic {
    return new Anthropic({
      apiKey: 'test',
      maxRetries: 0,
      fetch: (_url, init) => {
        sent.push(JSON.parse(init?.body as string));
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { 'content-type': 'application/json' },
          }),
        );
      },
    });
  }

  it('caches the system prompt and uses a strict tool with auto tool_choice', async () => {
    const sent: unknown[] = [];
    const sdk = sdkReturning(
      200,
      {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: 'submit',
            input: { category: 'setup', reason: 'domain', confidence: 0.7 },
          },
        ],
        stop_reason: 'tool_use',
        stop_sequence: null,
        usage: {
          input_tokens: 50,
          output_tokens: 20,
          cache_read_input_tokens: 600,
          cache_creation_input_tokens: 0,
        },
      },
      sent,
    );
    const settings = settingsInTempDir();
    const client = clientWith(settings, new AnthropicProvider(sdk));

    const { output, record } = await ask(client);

    const body = sent[0] as Record<string, unknown>;
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.system).toEqual([
      { type: 'text', text: prompt.text, cache_control: { type: 'ephemeral' } },
    ]);
    expect(body.tool_choice).toEqual({ type: 'auto' });
    expect(body.output_config).toEqual({ effort: 'low' });
    const [tool] = body.tools as {
      strict: boolean;
      input_schema: { additionalProperties: boolean };
    }[];
    expect(tool?.strict).toBe(true);
    expect(tool?.input_schema.additionalProperties).toBe(false);
    expect(output.category).toBe('setup');
    expect(record.cacheReadTokens).toBe(600);
  });

  it('retries a 429 and then reports the LLM as unavailable', async () => {
    const sent: unknown[] = [];
    const sdk = sdkReturning(
      429,
      { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } },
      sent,
    );

    await expect(
      ask(clientWith(settingsInTempDir(), new AnthropicProvider(sdk))),
    ).rejects.toBeInstanceOf(LLMUnavailable);
    expect(sent).toHaveLength(3);
  });
});
