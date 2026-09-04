import { getApiSecret, getBackendUrl } from '@/services/ai/config';

/**
 * One place that knows how to talk to the gateway, shared by every endpoint
 * except extraction - which had this inline before there was more than one.
 */

export class GatewayError extends Error {
  /** null when the request never got an answer at all. */
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
  }
}

const REQUEST_TIMEOUT_MS = 60_000;

export async function postToGateway<T>(path: string, body: unknown): Promise<T> {
  const [baseUrl, secret] = await Promise.all([getBackendUrl(), getApiSecret()]);
  if (!baseUrl || !secret) {
    throw new GatewayError('Add your gateway URL and secret in Settings.', null);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new GatewayError(`Could not reach ${baseUrl}.`, null);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new GatewayError(`The gateway answered ${response.status}.`, response.status);
  }

  return (await response.json()) as T;
}
