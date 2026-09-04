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
  | { ok: true; model: string; url: string }
  | { ok: false; reason: string };

/**
 * Hits /health with the stored credentials so a misconfigured gateway says so
 * here, rather than surfacing later as a failed entry with no explanation.
 */
export async function testGateway(): Promise<GatewayCheck> {
  const [url, secret] = await Promise.all([getBackendUrl(), getApiSecret()]);
  if (!url) return { ok: false, reason: 'No gateway URL saved yet.' };
  if (!secret) return { ok: false, reason: 'No shared secret saved yet.' };
  if (!/^https?:\/\//.test(url)) {
    return { ok: false, reason: 'The URL must start with http:// or https://' };
  }

  try {
    const response = await fetch(`${url}/health`);
    if (!response.ok) {
      return { ok: false, reason: `The gateway answered ${response.status}.` };
    }
    const body = (await response.json()) as { model?: string };
    // The URL comes back with the result: a stale answer from a gateway you
    // stopped pointing at is otherwise indistinguishable from a fresh one.
    return { ok: true, model: body.model ?? 'unknown', url };
  } catch {
    return { ok: false, reason: `Could not reach ${url}. Check the URL and that it is running.` };
  }
}
