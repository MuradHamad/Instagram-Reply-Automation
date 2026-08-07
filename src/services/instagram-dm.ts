import type { Env } from "../utils/config";
import { getAccessToken } from "./token";

const TIMEOUT_MS = 8000;

export async function sendDM(
  commentId: string,
  text: string,
  env: Env,
): Promise<string> {
  const url = `https://graph.instagram.com/v25.0/${env.INSTAGRAM_USER_ID}/messages`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await getAccessToken(env)}`,
      },
      body: JSON.stringify({
        recipient: { comment_id: commentId },
        message: { text },
      }),
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("Instagram DM API timeout");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Instagram DM API error ${response.status}: ${err}`);
  }

  const data = (await response.json()) as { message_id: string };
  if (!data.message_id) throw new Error("Instagram DM API returned no message_id");

  return data.message_id;
}
