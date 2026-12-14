import { describe, expect, it } from 'vitest';

import { apiBases } from '../src/config';

describe('apiBases', () => {
  it('reads base paths from build-time env', () => {
    expect(apiBases).toEqual({
      knowledge: '/api/knowledge',
      inbox: '/api/inbox',
      scoping: '/api/scoping',
    });
  });
});
