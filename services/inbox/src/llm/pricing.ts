import { readFileSync } from 'node:fs';

import { z } from 'zod';

import { UnpricedModel } from '../errors.js';

const PER_MILLION = 1_000_000;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export const noUsage: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

const priceEntry = z.object({
  input: z.number().nullable(),
  output: z.number().nullable(),
  cache_read: z.number().nullable(),
  cache_write: z.number().nullable(),
});
const pricingFile = z.object({ models: z.record(z.string(), priceEntry) });

interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export class Pricing {
  constructor(private readonly prices: ReadonlyMap<string, ModelPrice>) {}

  static load(file: string): Pricing {
    const parsed = pricingFile.parse(JSON.parse(readFileSync(file, 'utf8')));
    const prices = new Map<string, ModelPrice>();
    for (const [model, p] of Object.entries(parsed.models)) {
      if (
        p.input === null ||
        p.output === null ||
        p.cache_read === null ||
        p.cache_write === null
      ) {
        continue;
      }
      prices.set(model, {
        input: p.input,
        output: p.output,
        cacheRead: p.cache_read,
        cacheWrite: p.cache_write,
      });
    }
    return new Pricing(prices);
  }

  costUsd(model: string, usage: Usage): number {
    const price = this.prices.get(model);
    // An unpriced model would make the spend cap meaningless, so refuse instead of counting $0.
    if (!price) {
      throw new UnpricedModel(`no complete price for ${model} in config/pricing.json`);
    }
    return (
      (usage.inputTokens * price.input +
        usage.outputTokens * price.output +
        usage.cacheReadTokens * price.cacheRead +
        usage.cacheWriteTokens * price.cacheWrite) /
      PER_MILLION
    );
  }
}
