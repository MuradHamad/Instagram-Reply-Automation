import type { Env } from "../utils/config";
import { getAccessToken } from "./token";

const TIMEOUT_MS = 8000;

export async function replyToComment(
  commentId: string,
  message: string,
  env: Env,
): Promise<string> {
  const url = `https://graph.instagram.com/v25.0/${commentId}/replies`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        message,
        access_token: await getAccessToken(env),
      }).toString(),
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("Instagram API timeout");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Instagram API error ${response.status}: ${err}`);
  }

  const data = (await response.json()) as { id: string };
  if (!data.id) throw new Error("Instagram API returned no reply ID");

  return data.id;
}
