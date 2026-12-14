import { z } from 'zod';

import { ServiceUnavailable, type ServiceName } from './errors';
import { requestJson, type Endpoint } from './http';

const healthSchema = z.object({ status: z.string() }).loose();

export type HealthState = 'up' | 'degraded' | 'down';

export interface HealthClient {
  check(signal?: AbortSignal): Promise<HealthState>;
}

export function createHealthClient(endpoint: Endpoint): HealthClient {
  return {
    async check(signal) {
      try {
        const body = await requestJson(endpoint, {
          method: 'GET',
          path: '/health',
          schema: healthSchema,
          signal,
        });
        return body.status === 'ok' ? 'up' : 'degraded';
      } catch (error) {
        if (error instanceof ServiceUnavailable) {
          return 'down';
        }
        // Answering at all, even with an odd body, is not the same as being down.
        return 'degraded';
      }
    },
  };
}

export const healthServices: readonly ServiceName[] = ['knowledge', 'inbox', 'scoping'];
