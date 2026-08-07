import { Hono } from "hono";
import type { AppBindings } from "../utils/config";

const health = new Hono<AppBindings>();

health.get("/health", (c) =>
  c.json({ status: "ok", timestamp: new Date().toISOString() }),
);

export default health;
