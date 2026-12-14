import type Anthropic from '@anthropic-ai/sdk';

import type { Usage } from './pricing.js';

export type JsonSchema = Record<string, unknown>;
export type Effort = 'low' | 'medium' | 'high';

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: JsonSchema;
}

export interface ProviderRequest {
  model: string;
  effort: Effort;
  system: string;
  tool: ToolSpec;
  content: Anthropic.ContentBlockParam[];
  maxTokens: number;
  promptRef: string;
}

export interface ProviderResponse {
  toolInput: unknown;
  stopReason: string;
  usage: Usage;
  requestId: string | null;
}

/** Rate limits, 5xx, timeouts and connection errors: worth retrying. */
export class TransientProviderError extends Error {}

export interface Provider {
  readonly name: string;
  call(request: ProviderRequest): Promise<ProviderResponse>;
}
