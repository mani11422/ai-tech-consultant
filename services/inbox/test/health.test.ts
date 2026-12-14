import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { loadSettings } from '../src/settings.js';

describe('health', () => {
  it('reports ok', async () => {
    const response = await request(createApp(loadSettings({}))).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', service: 'inbox', llm_provider: 'stub' });
  });

  it('allows the configured dev origin and no other', async () => {
    const app = createApp(loadSettings({ CORS_ORIGINS: '["http://localhost:5173"]' }));

    const allowed = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    const other = await request(app).get('/health').set('Origin', 'http://evil.example');

    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('settings', () => {
  it('treats blank env values as unset', () => {
    expect(loadSettings({ INBOX_PORT: '' }).INBOX_PORT).toBe(8002);
  });

  it('rejects a CORS_ORIGINS value that is not a JSON list', () => {
    expect(() => loadSettings({ CORS_ORIGINS: 'http://localhost:5173' })).toThrow();
  });

  it('refuses the anthropic provider without an API key', () => {
    expect(() => loadSettings({ LLM_PROVIDER: 'anthropic' })).toThrow(/ANTHROPIC_API_KEY/);
    expect(loadSettings({ LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' }).LLM_PROVIDER).toBe(
      'anthropic',
    );
  });
});
