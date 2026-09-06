import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

import { getSetting, setSetting } from '@/db/repositories/settings';

const SETTING_BACKEND_URL = 'backend_url';
const SECURE_API_SECRET = 'en_diary_api_secret';

/**
 * In development the phone is already talking to Metro on this machine, so
 * the gateway is that same host on 8000. Typing the IP by hand is the step
 * that goes wrong - it changes with the network, and `localhost` on a phone
 * means the phone.
 */
export function devGatewayUrl(): string | null {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:8000` : null;
}

/** The URL is not a secret, so it lives in the settings table. */
export async function getBackendUrl(): Promise<string | null> {
  const stored = await getSetting(SETTING_BACKEND_URL);
  // Blank counts as unset, so emptying the field in Settings is how you get
  // the development default back rather than a dead end.
  return stored?.trim() ? stored : devGatewayUrl();
}

export function setBackendUrl(url: string): Promise<void> {
  return setSetting(SETTING_BACKEND_URL, url.trim().replace(/\/+$/, ''));
}

/** The shared secret is. It never goes in the settings table or in the app. */
export function getApiSecret(): Promise<string | null> {
  return SecureStore.getItemAsync(SECURE_API_SECRET);
}

export function setApiSecret(secret: string): Promise<void> {
  return SecureStore.setItemAsync(SECURE_API_SECRET, secret.trim());
}

export type GatewayCheck =
  /** `secretChecked` is false against a gateway too old to have /verify: the
   *  address is proven, the secret is not, and saying so beats implying both. */
  | { ok: true; model: string; url: string; secretChecked: boolean }
  | { ok: false; reason: string };

/**
 * A wrong IP is the ordinary case here - it changes with the network - and an
 * unroutable address does not refuse a connection, it says nothing at all.
 * Left to the platform that is a 30 second stall or worse before anything
 * appears on screen, which reads as the app being broken rather than the
 * address being wrong. Seven seconds is far longer than a gateway on the same
 * Wi-Fi ever needs, and short enough to still feel like an answer.
 */
const CHECK_TIMEOUT_MS = 7_000;

type Probe =
  | { ok: true; status: number; body: unknown }
  | { ok: false; timedOut: boolean };

async function probe(url: string, secret?: string): Promise<Probe> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: secret ? { Authorization: `Bearer ${secret}` } : undefined,
    });
    const body = await response.json().catch(() => null);
    return { ok: true, status: response.status, body };
  } catch (error) {
    // An abort and a refused connection are different problems with different
    // fixes, and saying "could not reach" for both sends the user to the wrong
    // one. DOMException is what fetch throws on abort in Hermes.
    return { ok: false, timedOut: error instanceof Error && error.name === 'AbortError' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Two questions, because they fail differently and /health can only answer the
 * first: is the gateway reachable, and does the secret match. /health is open
 * by design, so a wrong secret used to pass this test and surface later as a
 * 401 on the first Summarize with nothing pointing back to here.
 */
export async function testGateway(): Promise<GatewayCheck> {
  const [url, secret] = await Promise.all([getBackendUrl(), getApiSecret()]);
  if (!url) return { ok: false, reason: 'No gateway URL saved yet.' };
  if (!secret) return { ok: false, reason: 'No shared secret saved yet.' };
  if (!/^https?:\/\//.test(url)) {
    return { ok: false, reason: 'The URL must start with http:// or https://' };
  }

  const health = await probe(`${url}/health`);
  if (!health.ok) {
    return {
      ok: false,
      reason: health.timedOut
        ? `${url} did not answer within ${CHECK_TIMEOUT_MS / 1000} seconds. Check the address is this machine's current one, and that the phone is on the same Wi-Fi.`
        : `Could not reach ${url}. Check the URL and that the gateway is running.`,
    };
  }
  if (health.status !== 200) {
    return { ok: false, reason: `The gateway answered ${health.status} on /health.` };
  }

  const verified = await probe(`${url}/verify`, secret);
  if (!verified.ok) {
    return {
      ok: false,
      reason: verified.timedOut
        ? `${url} answered /health but not /verify. Try again.`
        : `Reached ${url}, but the check for the secret failed.`,
    };
  }
  if (verified.status === 401) {
    return { ok: false, reason: 'The gateway is running, but this secret is not the one it wants.' };
  }
  if (verified.status === 500) {
    return { ok: false, reason: 'The gateway is running but has no API_SECRET set. Fill it in backend/.env.' };
  }
  // An older gateway has no /verify at all. The secret is unproven, but the
  // reachable half is still worth reporting rather than failing outright.
  if (verified.status === 404) {
    const model = (health.body as { model?: string } | null)?.model;
    return { ok: true, model: model ?? 'unknown', url, secretChecked: false };
  }
  if (verified.status !== 200) {
    return { ok: false, reason: `The gateway answered ${verified.status} on /verify.` };
  }

  const model = (verified.body as { model?: string } | null)?.model;
  // The URL comes back with the result: a stale answer from a gateway you
  // stopped pointing at is otherwise indistinguishable from a fresh one.
  return { ok: true, model: model ?? 'unknown', url, secretChecked: true };
}
