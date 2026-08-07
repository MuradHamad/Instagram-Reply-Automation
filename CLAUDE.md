# CLAUDE.md — agent notes for instagram-reply-automation

Read README.md first — it documents the full architecture, Meta dashboard setup, KV data model, and the incident history. This file only adds what an agent needs to operate safely.

## What this is

Cloudflare Worker (Hono + TypeScript) that answers Instagram comments with a DM + public reply when a configured keyword matches. **Live in production** at `https://instagram-reply-automation.murad-hamad-2004.workers.dev` for the account @muradhamad_.

## Commands

```bash
npm run dev          # local dev (wrangler dev)
npm run deploy       # deploy to production — this touches the LIVE service
npx tsc --noEmit     # type-check (no test suite exists)
npx wrangler tail instagram-reply-automation --format pretty   # live logs
```

Always type-check before deploying. There is no staging environment; every deploy is production.

## Non-obvious facts (violating these has broken production before)

1. **`META_APP_SECRET` must be the Instagram app secret** (app id `894569063625926`, found inside the use-case API setup page), NOT the parent Meta app secret (app id `1499481808368391`). Webhook HMAC verification fails otherwise.
2. **Never update secrets with the interactive `wrangler secret put` prompt** on this machine — pasted values have been silently corrupted (a token was once stored as 1 character). Use `echo VALUE | npx wrangler secret put NAME`, then verify empirically with `scripts/send-test-webhook.ps1 -AppSecret <instagram_app_secret>` (expect `200 EVENT_RECEIVED`).
3. **Token precedence**: `getAccessToken()` prefers KV `auth:access_token` (written by the daily refresh cron) over the `INSTAGRAM_ACCESS_TOKEN` secret. After manually rotating the secret, delete that KV key or the worker keeps using the old token.
4. The worker replies to comments, and its own reply arrives back as a webhook event — the self-comment check (`from.id === INSTAGRAM_USER_ID`) is what prevents an infinite loop. Do not remove it.
5. A failed DM intentionally skips the public reply and does NOT mark the comment as replied, so Meta's retry can re-attempt. Keep that ordering.
6. Real secret values live in `credintials.txt.local` (gitignored). Never commit it; never echo its contents into committed files.

## Where things are configured

- Per-post automation: KV keys `post:<media_id>` (see README for the JSON shape and the add-a-post command).
- Cron (token refresh, daily 03:00 UTC): `[triggers]` in `wrangler.toml`, handler in `src/index.ts` → `scheduled()`.
- Meta webhook subscription: Meta dashboard → app `account_reply_automation` → use case → API setup with Instagram login → Configure webhooks.

## User context

The project owner is not a backend expert — prefer giving exact copy-paste commands over descriptions, and verify results yourself via logs/API calls instead of assuming a manual step succeeded.
