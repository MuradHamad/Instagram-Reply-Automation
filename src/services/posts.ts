import type { Env } from "../utils/config";

export type PostConfig = {
  keyword: string;
  comment_reply: string;
  dm_message: string;
};

export async function getPostConfig(
  mediaId: string,
  env: Env,
): Promise<PostConfig | null> {
  const raw = await env.KV.get(`post:${mediaId}`);
  if (raw === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn(`[posts] malformed JSON for post:${mediaId}`);
    return null;
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof (parsed as Record<string, unknown>).keyword !== "string" ||
    typeof (parsed as Record<string, unknown>).comment_reply !== "string" ||
    typeof (parsed as Record<string, unknown>).dm_message !== "string" ||
    !(parsed as Record<string, unknown>).keyword ||
    !(parsed as Record<string, unknown>).comment_reply ||
    !(parsed as Record<string, unknown>).dm_message
  ) {
    console.warn(`[posts] invalid config fields for post:${mediaId}`);
    return null;
  }

  return parsed as PostConfig;
}
