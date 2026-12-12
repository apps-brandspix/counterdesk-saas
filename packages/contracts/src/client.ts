import createFetchClient, { type ClientOptions } from 'openapi-fetch';
import type { paths } from './generated/api-types.js';

export interface CounterDeskClientConfig {
  baseUrl: string;
  getAccessToken?: () => string | null | undefined | Promise<string | null | undefined>;
  fetch?: ClientOptions['fetch'];
}

/**
 * Creates a type-safe REST client generated from openapi.yaml.
 */
export function createApiClient(config: CounterDeskClientConfig) {
  const client = createFetchClient<paths>({
    baseUrl: config.baseUrl,
    fetch: config.fetch,
  });

  if (config.getAccessToken) {
    client.use({
      async onRequest({ request }) {
        const token = await config.getAccessToken?.();
        if (token) {
          request.headers.set('Authorization', `Bearer ${token}`);
        }
        return request;
      },
    });
  }

  return client;
}

export type CounterDeskApiClient = ReturnType<typeof createApiClient>;
export type { paths, components, operations } from './generated/api-types.js';
