# Instagram Reply Automation

A Cloudflare Worker that automates Instagram comment responses. When someone comments on a configured post with a specific keyword, it automatically sends them a DM and replies publicly to their comment.

**Status: LIVE in production since 2026-08-07.** End-to-end verified with a real comment (DM delivered, public reply posted, dedup stored).

- Live worker: `https://instagram-reply-automation.murad-hamad-2004.workers.dev`
- Instagram account: **@muradhamad_** (Business/Creator account)
- Meta app: **account_reply_automation** — published (Live mode)

## How it works (full flow)

1. Someone comments on one of the configured posts.
2. Meta sends a webhook `POST /webhook` with the comment event, signed with HMAC-SHA256 in the `X-Hub-Signature-256` header.
3. The worker verifies the signature against `META_APP_SECRET` (constant-time compare). Invalid = 403, and Meta will retry the delivery for a while.
4. The worker returns `200 EVENT_RECEIVED` immediately and processes the event async via `executionCtx.waitUntil`.
5. Processing per comment event:
   - Skip if the commenter is the account itself (`from.id === INSTAGRAM_USER_ID`) — this also prevents infinite loops, because the worker's own public reply comes back as a new webhook event.
   - Skip if already replied (KV key `replied:<comment_id>` exists).
   - Look up the post config in KV (`post:<media_id>`). No config = post not automated, ignore.
   - Case-insensitive check: comment text must *contain* the configured keyword.
   - Send the DM (Private Reply) via `POST graph.instagram.com/v25.0/{INSTAGRAM_USER_ID}/messages` with `recipient: {comment_id}`.
   - Post the public comment reply via `POST graph.instagram.com/v25.0/{comment_id}/replies`.
   - Mark `replied:<comment_id>` in KV with 7-day TTL.
   - If the DM fails, the public reply is skipped and the comment is NOT marked replied (so a Meta retry can attempt again).

## Tech stack

- [Cloudflare Workers](https://workers.cloudflare.com/) + [Hono](https://hono.dev/) (TypeScript)
- Cloudflare KV — post configs, dedup, refreshed token storage
- Wrangler 3.x for deploys (`npm run deploy` = `wrangler deploy --minify`)
- Instagram Graph API **v25.0** ("Instagram API with Instagram Login" product)

## Project structure

```
├── src/
│   ├── index.ts              # Hono app entry + scheduled() cron handler
│   ├── routes/
│   │   ├── health.ts         # GET /health
│   │   ├── webhook.ts        # GET/POST /webhook — verification + comment events
│   │   └── privacy.ts        # GET /privacy — privacy policy page (required for Meta app publish)
│   ├── services/
│   │   ├── dedup.ts          # replied:<comment_id> KV keys, 7-day TTL
│   │   ├── instagram.ts      # Public comment reply via Graph API
│   │   ├── instagram-dm.ts   # DM (Private Reply) via Graph API
│   │   ├── posts.ts          # post:<media_id> KV config lookup + validation
│   │   └── token.ts          # Access-token read + daily auto-refresh
│   └── utils/
│       ├── config.ts         # Env type (secrets + KV binding)
│       └── signature.ts      # HMAC-SHA256 webhook signature verification
├── scripts/
│   └── send-test-webhook.ps1 # Sends a signed fake comment event to the live worker
├── wrangler.toml             # Worker config: KV binding + cron trigger
├── .dev.vars.example         # Env template for local dev
└── credintials.txt.local     # (gitignored) actual secret values — see below
```

## Endpoints

| Method | Path       | Description |
|--------|-----------|-------------|
| GET    | `/`        | Service name |
| GET    | `/health`  | Health check with timestamp |
| GET    | `/webhook` | Meta webhook verification handshake (`hub.challenge` echo) |
| POST   | `/webhook` | Comment event receiver (signature-verified) |
| GET    | `/privacy` | Privacy policy page — used as the Meta app's Privacy Policy URL |

## Secrets (Cloudflare Worker secrets)

Current values are kept in `credintials.txt.local` (gitignored — **never commit it**).

| Secret | What it is | Where to get it |
|--------|-----------|-----------------|
| `META_APP_SECRET` | **Instagram app secret** — used to verify webhook signatures | Meta dashboard → Use cases → Manage messaging & content on Instagram → API setup with Instagram login → Instagram app secret |
| `INSTAGRAM_ACCESS_TOKEN` | Long-lived (60-day) Instagram user token | Same API setup page → Generate access tokens |
| `INSTAGRAM_USER_ID` | IG Business account id: `17841480182413512` | `GET /me?fields=user_id` with the token |
| `WEBHOOK_VERIFY_TOKEN` | Arbitrary string matching the webhook config in the Meta dashboard | You chose it at webhook setup |

### ⚠️ Critical lesson: which secret signs the webhooks

The Meta app has **two ids and two secrets**:

- Parent Meta app id `1499481808368391` (the id in dashboard URLs) with its own App Secret (App settings → Basic)
- **Instagram app id `894569063625926`** with its own **Instagram app secret** (inside the use-case API setup page)

**Webhooks are signed with the Instagram app secret, NOT the parent app secret.** This was proven by computing HMACs over captured raw payloads. If signature verification ever starts failing, check this first.

### ⚠️ Critical lesson: updating secrets

Interactive `npx wrangler secret put NAME` (hidden paste prompt) has silently stored corrupted values multiple times on this machine (once a 1-character token). Always use the pipe form and verify afterwards:

```powershell
echo THE_VALUE | npx wrangler secret put SECRET_NAME
```

Verify with the test script (below) — never trust the "Uploaded secret" success message alone.

## Access token lifecycle (auto-refresh)

Instagram long-lived tokens expire after **60 days**. This killed the project once (token expired 2026-06-22; automation was silently dead until 2026-08-07).

Now automated: a cron trigger (`0 3 * * *`, daily 03:00 UTC, configured in `wrangler.toml`) calls `GET graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token` and stores the fresh token in KV.

- `src/services/token.ts` → `getAccessToken()`: returns KV `auth:access_token` if present, else the `INSTAGRAM_ACCESS_TOKEN` secret.
- Refresh only works on tokens ≥ 24h old; a failure logs `[token] refresh failed` and retries next day. Harmless unless it fails for weeks.
- **To force the worker onto a newly-set secret**, delete the KV override: `npx wrangler kv key delete "auth:access_token" --binding=KV`
- If the token ever fully expires, refresh is impossible — generate a new token in the Meta dashboard (API setup page → Generate token) and store it as the secret.

## KV data model

Namespace id `89c86ec6d6c64fcab1e08d70487d6f62`, bound as `KV`.

| Key pattern | Value | Purpose |
|------------|-------|---------|
| `post:<MEDIA_ID>` | `{"keyword":"...","comment_reply":"...","dm_message":"..."}` | Per-post automation config |
| `replied:<COMMENT_ID>` | `"1"` (TTL 7 days) | Dedup — never reply twice |
| `auth:access_token` | token string | Freshest token from the refresh cron |
| `auth:refreshed_at` | ISO timestamp | Last successful refresh |

### Currently configured posts

| Media ID | Keyword | Action |
|----------|---------|--------|
| `18079492703568856` | `link` | DM: Cavman repo link (github.com/muradbuilds/cavman); reply: "Sent! Check your DMs" |

### Add a new automated post

```powershell
npx wrangler kv key put "post:MEDIA_ID_HERE" '{\"keyword\":\"your keyword\",\"comment_reply\":\"public reply text\",\"dm_message\":\"DM text\"}' --binding=KV
```

To find a post's media id: `GET graph.instagram.com/v25.0/me/media?fields=id,caption,permalink` with the access token, and match by caption/permalink. Matching is case-insensitive substring — keyword "link" matches "send me the LINK please".

## Meta dashboard configuration (already done, for reference)

App: **account_reply_automation** (`developers.facebook.com/apps/1499481808368391`), business id `799737646151111`.

1. Use case: **Manage messaging & content on Instagram** → API setup with Instagram login.
2. Instagram account @muradhamad_ connected and token generated there.
3. Webhooks (same page, "Configure webhooks"):
   - Callback URL: `https://instagram-reply-automation.murad-hamad-2004.workers.dev/webhook`
   - Verify token: must equal the `WEBHOOK_VERIFY_TOKEN` secret
   - Field **comments** subscribed (v25.0). `messages`/`message_reads`/`live_comments` are also subscribed — the worker ignores non-comment fields, but they generate log noise; unsubscribing them is optional.
4. App settings → Basic: Privacy Policy URL + data deletion URL point to the worker's `/privacy` page; category set.
5. **App is Published (Live).** This matters: an unpublished app only receives webhook events for accounts with a role on the app (admin/tester) — comments from strangers are silently not delivered.

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars   # fill with real values for local runs
npm run dev                       # wrangler dev
npm run deploy                    # deploy to production
npx tsc --noEmit                  # type-check
```

## Testing & debugging

### Signed fake-comment test (no Instagram needed)

```powershell
.\scripts\send-test-webhook.ps1 -AppSecret "<INSTAGRAM_APP_SECRET>"
```

Sends a properly-signed fake comment ("send me the link please" on the Cavman post) to the live worker. Expected results:

- `403 Invalid signature` → the `META_APP_SECRET` in Cloudflare doesn't match the secret you passed (or is corrupted).
- `200 EVENT_RECEIVED` + log `DM failed ... The requested user cannot be found` → **everything works**; the error is correct because the fake comment id doesn't exist.

### Live logs

```bash
npx wrangler tail instagram-reply-automation --format pretty
```

Log lines to know:
- `[process] handled <comment_id> from @<user> on media <id>` — full success
- `[process] skip self comment <id>` — own comment or own reply echo, correct behavior
- `[process] already replied to <id>` — dedup hit
- `[webhook] invalid signature` — secret mismatch (see lessons above)
- `[token] refreshed; expires in N days` / `[token] refresh failed` — cron outcomes

### Meta-side test button

Webhook config page → **Test** next to `comments` → "Send to server". Sends a sample payload (media id `123123123` — no KV config, so it's ignored after the signature check). Good for verifying signature + delivery only.

### Troubleshooting checklist (in order)

1. `curl https://instagram-reply-automation.murad-hamad-2004.workers.dev/health` — worker up?
2. `wrangler tail` while someone comments — does the event arrive at all?
   - No event → Meta side: app still published? webhook subscription still active?
   - `invalid signature` → `META_APP_SECRET` wrong; must be the **Instagram app secret** (see lessons).
   - `DM failed ... code 190` → token expired/invalid; check KV `auth:access_token`, regenerate token if needed.
   - `DM failed ... cannot be found` → normal for fake/test comment ids.
3. Comment arrived but ignored silently → no `post:<media_id>` config in KV, or keyword not contained in the comment text.
4. Meta retries failed deliveries with backoff for up to ~a day — after fixing a secret issue, old queued events may replay.

## History / incident log

- **2026-04 – 2026-05**: initial build + deploy.
- **2026-06-22**: access token expired; automation silently dead (no alerting existed).
- **2026-08-04 – 2026-08-07**: recovery. New token generated; discovered webhook signatures had been failing because `META_APP_SECRET` held the wrong secret — webhooks are signed with the **Instagram app secret** (`894569063625926`), not the parent app secret. Also `INSTAGRAM_ACCESS_TOKEN` was at one point stored as a single character due to a paste failure at wrangler's hidden prompt. Both fixed via pipe-form secret puts + empirical verification with the signed test script. Token auto-refresh cron added. Privacy page added and app published. End-to-end verified with a real comment.

## License

Private — not open source.
