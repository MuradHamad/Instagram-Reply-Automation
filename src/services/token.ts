import type { Env } from "../utils/config";

const KV_TOKEN_KEY = "auth:access_token";
const KV_REFRESHED_AT_KEY = "auth:refreshed_at";
const TIMEOUT_MS = 8000;

/**
 * Returns the freshest known access token: the KV-stored one (kept alive by
 * the refresh cron) if present, otherwise the INSTAGRAM_ACCESS_TOKEN secret.
 * To force the worker back onto a newly-set secret, delete the
 * `auth:access_token` key from KV.
 */
export async function getAccessToken(env: Env): Promise<string> {
  const stored = await env.KV.get(KV_TOKEN_KEY);
  return stored ?? env.INSTAGRAM_ACCESS_TOKEN;
}

/**
 * Exchanges the current long-lived token for a new 60-day one and stores it
 * in KV. Instagram only allows refreshing tokens that are at least 24 hours
 * old; younger tokens fail here, which is harmless — the cron retries daily.
 */
export async function refreshAccessToken(env: Env): Promise<void> {
  const current = await getAccessToken(env);
  const url =
    "https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${current}` },
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("Instagram token refresh timeout");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Instagram token refresh error ${response.status}: ${err}`);
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error("Instagram token refresh returned no access_token");
  }

  await env.KV.put(KV_TOKEN_KEY, data.access_token);
  await env.KV.put(KV_REFRESHED_AT_KEY, new Date().toISOString());
  console.log(
    `[token] refreshed; expires in ${Math.round((data.expires_in ?? 0) / 86400)} days`,
  );
}
