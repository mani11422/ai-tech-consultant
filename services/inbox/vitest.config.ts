import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    env: { LLM_PROVIDER: 'stub', ANTHROPIC_API_KEY: '' },
  },
});
