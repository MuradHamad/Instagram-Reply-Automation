import { Hono } from "hono";
import type { AppBindings, Env } from "./utils/config";
import webhook from "./routes/webhook";
import health from "./routes/health";
import privacy from "./routes/privacy";
import { refreshAccessToken } from "./services/token";

const app = new Hono<AppBindings>();

app.route("/", health);
app.route("/", webhook);
app.route("/", privacy);

app.get("/", (c) => c.text("instagram-reply-automation"));

export default {
  fetch: app.fetch,
  async scheduled(
    _event: ScheduledEvent,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      refreshAccessToken(env).catch((e) =>
        console.error(
          "[token] refresh failed:",
          e instanceof Error ? e.message : e,
        ),
      ),
    );
  },
};
