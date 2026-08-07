import type { Env } from "../utils/config";

const TTL_SECONDS = 604800; // 7 days

function key(commentId: string): string {
  return `replied:${commentId}`;
}

export async function hasReplied(commentId: string, env: Env): Promise<boolean> {
  const val = await env.KV.get(key(commentId));
  return val !== null;
}

export async function markReplied(commentId: string, env: Env): Promise<void> {
  await env.KV.put(key(commentId), "1", { expirationTtl: TTL_SECONDS });
}
