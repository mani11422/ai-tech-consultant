import Anthropic from '@anthropic-ai/sdk';

import { LLMUnavailable } from '../errors.js';
import {
  TransientProviderError,
  type Provider,
  type ProviderRequest,
  type ProviderResponse,
} from './provider.js';

export class AnthropicProvider implements Provider {
  readonly name = 'anthropic';

  constructor(private readonly client: Anthropic) {}

  async call(request: ProviderRequest): Promise<ProviderResponse> {
    let message: Anthropic.Message;
    let requestId: string | null;
    try {
      const result = await this.client.messages
        .create({
          model: request.model,
          max_tokens: request.maxTokens,
          // The system prompt and tool are identical across calls of one prompt version,
          // so cache them; untrusted per-call data goes in messages after the breakpoint.
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          tools: [
            {
              name: request.tool.name,
              description: request.tool.description,
              input_schema: request.tool.inputSchema as Anthropic.Tool.InputSchema,
              strict: true,
            },
          ],
          // Forced tool_choice is rejected by current models; the prompt asks for the tool.
          tool_choice: { type: 'auto' },
          output_config: { effort: request.effort },
          messages: [{ role: 'user', content: request.content }],
        })
        .withResponse();
      message = result.data;
      requestId = result.request_id ?? null;
    } catch (error) {
      if (
        error instanceof Anthropic.RateLimitError ||
        error instanceof Anthropic.InternalServerError ||
        error instanceof Anthropic.APIConnectionError
      ) {
        throw new TransientProviderError(error.message);
      }
      if (error instanceof Anthropic.APIError) {
        throw new LLMUnavailable(`anthropic ${String(error.status)}: ${error.message}`);
      }
      throw error;
    }

    const toolUse = message.content.find(
      (block): block is Anthropic.ToolUseBlock =>
        block.type === 'tool_use' && block.name === request.tool.name,
    );
    return {
      toolInput: toolUse?.input,
      stopReason: message.stop_reason ?? 'unknown',
      usage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
      },
      requestId,
    };
  }
}
