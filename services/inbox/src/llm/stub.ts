import { noUsage } from './pricing.js';
import type { JsonSchema, Provider, ProviderRequest, ProviderResponse } from './provider.js';

export const STUB_MARK = '[stub]';

/** Deterministic, schema-valid output so everything runs without an API key. */
export class StubProvider implements Provider {
  readonly name = 'stub';

  call(request: ProviderRequest): Promise<ProviderResponse> {
    const schema = request.tool.inputSchema;
    const defs = (schema.$defs ?? {}) as Record<string, JsonSchema>;
    return Promise.resolve({
      toolInput: generate(schema, defs, request.promptRef),
      stopReason: 'tool_use',
      usage: noUsage,
      requestId: null,
    });
  }
}

function generate(schema: JsonSchema, defs: Record<string, JsonSchema>, at: string): unknown {
  if (typeof schema.$ref === 'string') {
    const target = defs[schema.$ref.split('/').pop() ?? ''];
    if (!target) throw new Error(`stub: unresolved $ref ${schema.$ref} at ${at}`);
    return generate(target, defs, at);
  }
  if ('const' in schema) return schema.const;
  if (Array.isArray(schema.enum)) return schema.enum[0];
  if (Array.isArray(schema.anyOf)) {
    const options = (schema.anyOf as JsonSchema[]).filter((s) => s.type !== 'null');
    return options[0] ? generate(options[0], defs, at) : null;
  }

  // Nullable fields arrive as a list such as ["string", "null"].
  const type = Array.isArray(schema.type)
    ? (schema.type as string[]).find((t) => t !== 'null')
    : schema.type;
  switch (type) {
    case 'object': {
      const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
      return Object.fromEntries(
        Object.entries(properties).map(([key, sub]) => [key, generate(sub, defs, `${at}.${key}`)]),
      );
    }
    case 'array': {
      const count = Math.max(typeof schema.minItems === 'number' ? schema.minItems : 1, 1);
      const items = (schema.items ?? {}) as JsonSchema;
      return Array.from({ length: count }, (_, i) => generate(items, defs, `${at}[${String(i)}]`));
    }
    case 'string':
      return `${STUB_MARK} ${at}`;
    case 'integer':
    case 'number':
      return typeof schema.minimum === 'number' ? schema.minimum : 0;
    case 'boolean':
      return false;
    case 'null':
      return null;
    default:
      throw new Error(`stub cannot generate a value for schema at ${at}`);
  }
}
