import { Hono } from "hono";
import type { AppBindings } from "../utils/config";
import { verifySignature } from "../utils/signature";
import { hasReplied, markReplied } from "../services/dedup";
import { replyToComment } from "../services/instagram";
import { sendDM } from "../services/instagram-dm";
import { getPostConfig } from "../services/posts";

type CommentChange = {
  field: string;
  value?: {
    id?: string;
    text?: string;
    from?: { id?: string; username?: string };
    media?: { id?: string };
  };
};

type WebhookPayload = {
  entry?: Array<{ changes?: CommentChange[] }>;
};

type CommentEvent = {
  commentId: string;
  text: string;
  username: string;
  fromId: string;
  mediaId: string;
};

const webhook = new Hono<AppBindings>();

webhook.get("/webhook", (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge");

  if (mode === "subscribe" && token === c.env.WEBHOOK_VERIFY_TOKEN && challenge) {
    return c.text(challenge, 200);
  }
  return c.text("Forbidden", 403);
});

webhook.post("/webhook", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-hub-signature-256");

  const valid = await verifySignature(rawBody, signature, c.env.META_APP_SECRET);
  if (!valid) {
    console.warn("[webhook] invalid signature");
    return c.text("Invalid signature", 403);
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    console.warn("[webhook] invalid JSON");
    return c.text("Bad Request", 400);
  }

  const env = c.env;
  const events = extractCommentEvents(payload);

  c.executionCtx.waitUntil(processComments(events, env));

  return c.text("EVENT_RECEIVED", 200);
});

function extractCommentEvents(payload: WebhookPayload): CommentEvent[] {
  const results: CommentEvent[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "comments") continue;
      const commentId = change.value?.id;
      const fromId = change.value?.from?.id;
      const mediaId = change.value?.media?.id;
      if (!commentId || !fromId || !mediaId) continue;
      results.push({
        commentId,
        text: change.value?.text ?? "",
        username: change.value?.from?.username ?? fromId,
        fromId,
        mediaId,
      });
    }
  }
  return results;
}

async function processComments(
  events: CommentEvent[],
  env: AppBindings["Bindings"],
): Promise<void> {
  for (const event of events) {
    try {
      if (event.fromId === env.INSTAGRAM_USER_ID) {
        console.log(`[process] skip self comment ${event.commentId}`);
        continue;
      }

      if (await hasReplied(event.commentId, env)) {
        console.log(`[process] already replied to ${event.commentId}`);
        continue;
      }

      const config = await getPostConfig(event.mediaId, env);
      if (!config) continue;

      if (!event.text.toLowerCase().includes(config.keyword.toLowerCase())) continue;

      try {
        await sendDM(event.commentId, config.dm_message, env);
      } catch (e) {
        console.error(`[process] DM failed for ${event.commentId}:`, e instanceof Error ? e.message : e);
        continue;
      }

      try {
        await replyToComment(event.commentId, config.comment_reply, env);
      } catch (e) {
        console.error(`[process] comment reply failed for ${event.commentId}:`, e instanceof Error ? e.message : e);
      }

      await markReplied(event.commentId, env);
      console.log(`[process] handled ${event.commentId} from @${event.username} on media ${event.mediaId}`);
    } catch (e) {
      console.error(
        `[process] unexpected error for commentId=${event.commentId}:`,
        e instanceof Error ? e.message : e,
      );
    }
  }
}

export default webhook;
