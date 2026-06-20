# Iris — Handoff Document

**Last updated:** 2026-06-19
**Project:** Headout hackathon — content-update Slack bot
**Repo:** `/Users/subash-headout/Desktop/slack-content`
**Owner:** Subash (@subash.s)

---

## 1. What Iris is (one paragraph)

Iris is a Slack bot. A content-team member @-mentions it with a natural-language request
(e.g. `@iris update TGID 1345 description = "Eiffel Tower at night"`). Iris uses OpenAI to
check the message is complete, posts an ack in the Slack thread, then forwards the **raw user
text** to a downstream service (**Glassboard**, a Replit app). Glassboard parses the text and
executes the content change, then calls back to Iris, which edits the Slack message to ✅/❌.
The Slack thread is the audit log.

Hackathon constraints: runs on a **laptop**, exposed via **ngrok**. No K8s, Helm, or CI.

---

## 2. Architecture — three hops

```
   Slack workspace
        │  (1) user @-mentions Iris
        ▼
   ┌─────────────────────────────────────────────┐
   │  IRIS  (our Node.js app, localhost:8080)     │
   │  exposed via ngrok                           │
   │                                              │
   │  - verifies Slack signature (Bolt)           │
   │  - auth guard: only ALLOWED_USER_GROUP_ID    │
   │  - OpenAI parse = COMPLETENESS GATE only     │
   │  - if incomplete → ask user for missing bits │
   │  - if complete → POST raw text to Glassboard │
   │  - receives signed callback → edits message  │
   └─────────────────────────────────────────────┘
        │  (2) POST /api/iris/jobs  { text, ... }
        │      Authorization: Bearer <token>
        ▼
   ┌─────────────────────────────────────────────┐
   │  GLASSBOARD  (Replit app — NOT built yet)    │
   │  https://4a1bd146-...riker.replit.dev:5000   │
   │                                              │
   │  - parses the text itself                    │
   │  - executes the content change               │
   │  - POSTs signed callback back to Iris        │
   └─────────────────────────────────────────────┘
        │  (3) POST <callback_url>  { status, ... }
        │      X-Signature: v1=<hmac>
        ▼
   back to IRIS /webhook/callback → edits Slack message
```

### Key design decision (made 2026-06-19)
**Iris does NOT send structured fields.** It sends the **raw user text**. Glassboard owns
all parsing + execution. Iris's OpenAI call is used *only* to decide whether the message is
complete enough to forward, or whether to ask the user for more detail first.

Rejected alternative: sending a structured `{action, entity, field, value}` envelope. Dropped
because the user wants Glassboard to be the single source of truth for parsing.

---

## 3. Current status — where we are

| Piece | Status | Notes |
|---|---|---|
| Iris code | ✅ Done | 33 unit tests pass, TypeScript clean |
| Iris sends raw text | ✅ Done | Envelope = `{ correlation_id, text, actor, source, callback_url }` |
| Iris `.env` | ⚠️ TODO | Real secrets not filled in yet |
| Slack app created | ⚠️ TODO | Manifest exists, not installed |
| ngrok | ✅ Running | `https://ea52-125-20-120-158.ngrok-free.app` (changes on restart) |
| Glassboard `/api/iris/jobs` | ❌ Not built | **Main blocker** — Glassboard team must build it |
| Glassboard callback dispatch | ❌ Not built | They sign + POST result back to Iris |

### THE BLOCKER
Glassboard has no endpoint to receive jobs yet. Even a fully-configured Iris has nothing to
POST to. Glassboard must build `POST /api/iris/jobs` (bearer-token auth) + the signed callback.

---

## 4. What's left to do

### A. Iris side (you — no code, just config)
1. Fill in `.env` (see section 6 for each variable + how to fetch it).
2. Create the Slack app from `manifest.yaml`, install it, set Event Subscriptions URL to
   `https://<ngrok>/slack/events`, invite `@iris` to a channel.
3. Test the Slack→Iris half: `@iris update TGID 1345` → expect a "missing fields" reply;
   `@iris update TGID 1345 description = "x"` → expect a parsed ack.
   (This works **without** Glassboard — DRY_RUN or a failed downstream POST still proves our half.)

### B. Glassboard side (their team — needs code)
1. Build `POST /api/iris/jobs` — bearer-token check, accepts `{ text, ... }`, returns 202.
2. Parse the text + execute the content change.
3. POST a signed callback to `callback_url` from the envelope.
4. Set two env vars: `IRIS_BEARER_TOKEN`, `DOWNSTREAM_WEBHOOK_SECRET`.
   (See section 7 for the full build brief to hand them.)

### C. Wire-up (both)
1. Agree on two shared secrets (you generate both — section 5).
2. You set `DOWNSTREAM_URL` + `DOWNSTREAM_AUTH_HEADER` in `.env`.
3. They set the matching env vars.
4. Run the test curl, then a full Slack message end-to-end.

---

## 5. The two shared secrets (you generate both)

```bash
openssl rand -hex 32    # → IRIS_BEARER_TOKEN  (proves Iris→Glassboard is authentic)
openssl rand -hex 32    # → DOWNSTREAM_WEBHOOK_SECRET (signs Glassboard→Iris callbacks)
```

| Secret | Iris `.env` | Glassboard env |
|---|---|---|
| Bearer token | `DOWNSTREAM_AUTH_HEADER=Bearer <t1>` | `IRIS_BEARER_TOKEN=<t1>` (no "Bearer ") |
| Webhook secret | `DOWNSTREAM_WEBHOOK_SECRET=<t2>` | `DOWNSTREAM_WEBHOOK_SECRET=<t2>` (identical) |

Glassboard generates nothing. You make both, you share both values with them.
**Note:** the webhook secret only matters for the callback (hop 3). If you defer the callback,
you only need the bearer token for now.

---

## 6. Iris `.env` — every variable + how to fetch it

```bash
# --- Slack ---
SLACK_BOT_TOKEN=xoxb-...          # Slack app → OAuth & Permissions → Bot User OAuth Token
SLACK_SIGNING_SECRET=...          # Slack app → Basic Information → App Credentials

# --- OpenAI ---
OPENAI_API_KEY=sk-...             # https://platform.openai.com/api-keys
OPENAI_MODEL=gpt-4o

# --- Auth guard ---
ALLOWED_USER_GROUP_ID=S0...       # Slack admin → Manage groups → URL shows S0XXXXXXX
                                  # or: curl -H "Authorization: Bearer xoxb-..." \
                                  #         https://slack.com/api/usergroups.list
DEV_ALLOWED_USER_IDS=             # only used when DRY_RUN=true; comma-separated U-IDs
                                  # get your own ID: curl auth.test with your bot token

# --- Downstream (Glassboard) ---
DOWNSTREAM_URL=https://4a1bd146-11d2-455c-9899-a0be56439bb4-00-cmac1z3lqj6r.riker.replit.dev:5000/api/iris/jobs
DOWNSTREAM_AUTH_HEADER=Bearer <t1>        # the bearer token you generated
DOWNSTREAM_WEBHOOK_SECRET=<t2>            # the webhook secret you generated

# --- Runtime ---
DRY_RUN=false                     # true = parse + ack in Slack but don't POST to Glassboard
PORT=8080
PUBLIC_BASE_URL=https://ea52-125-20-120-158.ngrok-free.app   # your ngrok URL (changes on restart)
LOG_LEVEL=info
LLM_TIMEOUT_MS=15000
DOWNSTREAM_TIMEOUT_MS=10000
```

### How to get the Slack tokens
1. https://api.slack.com/apps → Create New App → From an app manifest → paste `manifest.yaml`.
2. OAuth & Permissions → Install to Workspace → copy `xoxb-` token → `SLACK_BOT_TOKEN`.
3. Basic Information → Signing Secret → `SLACK_SIGNING_SECRET`.
4. Event Subscriptions → Request URL = `https://<ngrok>/slack/events` → Save (Iris must be running).
5. Invite `@iris` to your test channel.

---

## 7. Build brief for Glassboard (paste into their Replit AI)

```
BUILD TASK: Iris job intake endpoint + signed callback

Iris is a Slack bot. It forwards the raw user message text to you; YOU parse it and
execute the content change, then call back to Iris with the result.

──────────────────────────────────────────
THING 1 — POST /api/iris/jobs
──────────────────────────────────────────
Auth (check first): Authorization header must equal "Bearer " + IRIS_BEARER_TOKEN
  (env var). If missing/wrong → 401 { "error": "unauthorized" }.

Request body:
{
  "correlation_id": "c_01JX...",   // unique job id — store it, echo it in the callback
  "version": "1",
  "text": "update TGID 1345 description = 'Eiffel Tower at night'",  // RAW user message — YOU parse this
  "actor": { "slack_user_id": "U_ABC" },
  "source": { "channel_id": "C_X", "thread_ts": "...", "message_ts": "..." },
  "requested_at": "2026-06-19T18:00:00Z",
  "callback_url": "https://ea52-125-20-120-158.ngrok-free.app/webhook/callback"
}

Response (immediately, before processing):
  HTTP 202  { "ok": true, "correlation_id": "<same id>" }
On bad/incomplete input you cannot process: return 4xx (Iris posts an error in Slack).

──────────────────────────────────────────
THING 2 — Signed callback to callback_url
──────────────────────────────────────────
After processing, POST to the callback_url from the envelope:
  Body: { "correlation_id": "c_01JX...", "status": "success"|"failure",
          "message": "human readable", "details": {} }
  Headers (required):
    Content-Type: application/json
    X-Timestamp: <unix seconds>
    X-Signature: v1=<hmac>

  Signature:
    payload = "v1:" + timestamp + ":" + raw_body
    signature = "v1=" + HMAC_SHA256(DOWNSTREAM_WEBHOOK_SECRET, payload)

  Node example:
    const ts = String(Math.floor(Date.now()/1000));
    const body = JSON.stringify({ correlation_id, status, message });
    const sig = "v1=" + crypto.createHmac("sha256", process.env.DOWNSTREAM_WEBHOOK_SECRET)
      .update("v1:"+ts+":"+body).digest("hex");
    fetch(callback_url, { method:"POST",
      headers:{ "Content-Type":"application/json","X-Timestamp":ts,"X-Signature":sig }, body });

  Iris returns 200 on success; on 5xx, retry up to 3x.

──────────────────────────────────────────
THING 3 — Env vars to add on Glassboard
──────────────────────────────────────────
IRIS_BEARER_TOKEN=<shared with Iris team>
DOWNSTREAM_WEBHOOK_SECRET=<shared with Iris team>

TEST CURL:
curl -X POST https://4a1bd146-...riker.replit.dev:5000/api/iris/jobs \
  -H "Content-Type: application/json" -H "Authorization: Bearer <IRIS_BEARER_TOKEN>" \
  -d '{"correlation_id":"c_TEST001","version":"1","text":"update TGID 1345 description = \"x\"","actor":{"slack_user_id":"U_TEST"},"source":{"channel_id":"C_TEST","thread_ts":"1718800000.000100","message_ts":"1718800001.000100"},"requested_at":"2026-06-19T18:00:00Z","callback_url":"https://ea52-125-20-120-158.ngrok-free.app/webhook/callback"}'
Expected: HTTP 202, { "ok": true, "correlation_id": "c_TEST001" }
```

---

## 8. Codebase map

```
src/
  config.ts              Zod-validated env loader (fails fast at boot)
  logger.ts              pino + pino-pretty, redacts secrets
  index.ts               Express entry: loads auth, mounts /slack/events,
                         /webhook/callback (raw body), /health
  slack/
    app.ts               Bolt App + ExpressReceiver (verifies Slack signature)
    event-dedup.ts       in-memory TTL dedup on event_id (Slack retries)
    messages.ts          Block Kit templates (ack, missing-fields, success, failure)
    handlers/app-mention.ts   the only event handler — full flow lives here
  auth/
    usergroup.ts         boot-time usergroups.users.list → Set<string>; isAllowed();
                         fail-closed (process.exit) if lookup fails
  llm/
    schema.ts            Zod + OpenAI JSON schema (all 4 fields NULLABLE)
    prompt.ts            system prompt + few-shot examples
    openai-client.ts     singleton client
    parse.ts             OpenAI call + validate + 1 retry → completeness gate
  downstream/
    envelope.ts          builds { correlation_id, text, actor, source, callback_url }
    client.ts            axios POST, single attempt, optional bearer, DRY_RUN logs only
  state/
    correlation-store.ts in-memory Map: correlation_id → Slack message ref
  webhook/
    verify.ts            HMAC verify  v1:<ts>:<body>  + 5-min window + timingSafeEqual
    handler.ts           POST /webhook/callback → edit Slack message → delete correlation
scripts/
  mock-downstream.ts     fake Glassboard: 202 → 3s → signed callback (for offline demo)
  send-mention.ts        CLI: send a signed fake app_mention to Iris (no Slack needed)
  sign-webhook.sh        CLI: send a signed callback to Iris (no downstream needed)
tests/unit/              33 tests: dedup, usergroup, webhook-verify, envelope, llm-parse
plans/2026-06-19-content-update-slack-bot.md   original plan + Codex review findings
```

---

## 9. How to run

```bash
pnpm install
pnpm dev                  # Iris on :8080
pnpm mock-downstream      # fake Glassboard on :8081 (until real one is built)
pnpm demo                 # both at once (concurrently); ngrok still separate
# ngrok http 8080         # in its own terminal

pnpm test                 # 33 unit tests
pnpm typecheck            # tsc --noEmit
```

### Offline testing (no Slack / no Glassboard)
```bash
pnpm tsx scripts/send-mention.ts --user U123 --channel C456 \
  --text 'update TGID 1345 description = "Eiffel Tower"'
./scripts/sign-webhook.sh c_01HXXX success "Updated TGID 1345"
```

---

## 10. Key facts / gotchas

- **ngrok URL changes** when you restart ngrok. Update `PUBLIC_BASE_URL` in `.env` AND the
  Slack Event Subscriptions URL each time, or callbacks/events break.
- **Auth is fail-closed:** if the user-group lookup fails at boot, Iris refuses to start. For
  dev, set `DRY_RUN=true` + `DEV_ALLOWED_USER_IDS=<your U-id>` to bypass the group.
- **Three security hops:** Slack→Iris (Bolt verifies), Iris→Glassboard (bearer token),
  Glassboard→Iris (HMAC `v1:<ts>:<body>`). All three are independent.
- **Iris parses but does not send the parse.** The parse is a gate; Glassboard re-parses the text.
- **Slack 3-second rule:** Bolt acks the event immediately; the LLM call runs after the ack,
  so slow OpenAI calls won't cause Slack retries.

---

## 11. Open items / decisions still needed from Glassboard

1. Confirm endpoint path is `POST /api/iris/jobs` (assumed).
2. Confirm they're OK receiving raw `text` (not structured fields).
3. Confirm the callback body shape: `{ correlation_id, status, message?, details? }`.
4. Exchange the two secrets.
5. Decide whether the callback is in scope for the demo or deferred (Iris works either way;
   without the callback the Slack message just stays at "⏳ On it" instead of flipping to ✅).
```
