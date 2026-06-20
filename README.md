# Iris — Content Update Slack Bot

Mention `@iris` in Slack to create, update, or delete content entities (TGID, CE_ID, VID, …). Iris uses OpenAI to extract the intent, validates four mandatory fields, forwards to a downstream service, and edits the thread message with the result.

**Hackathon project.** Runs on a laptop, exposed via ngrok. No K8s, no Helm, no CI.

---

## Quick setup (10 minutes)

### 1. Clone & install

```bash
cd /Users/subash-headout/Desktop/slack-content
pnpm install
```

### 2. Create the Slack app

Paste `manifest.yaml` into https://api.slack.com/apps → **Create New App → From an app manifest**.

After installing:
- Copy **Bot Token** (`xoxb-…`) and **Signing Secret** from *Basic Information*.
- Invite `@iris` to your test channel.

### 3. Set up ngrok

```bash
ngrok http 8080
```

Copy the auto-assigned domain (e.g. `abc123.ngrok-free.app`) from the ngrok dashboard — you cannot choose this name on free tier.

In the Slack app → *Event Subscriptions*, set the Request URL to:
```
https://<your-ngrok-domain>/slack/events
```

### 4. Fill in `.env`

```bash
cp .env.example .env
```

Edit `.env`:
| Variable | Where to get it |
|---|---|
| `SLACK_BOT_TOKEN` | Slack app → OAuth & Permissions |
| `SLACK_SIGNING_SECRET` | Slack app → Basic Information |
| `OPENAI_API_KEY` | OpenAI platform |
| `ALLOWED_USER_GROUP_ID` | Slack admin → User Groups (e.g. `S0XXXXXXX`) |
| `DOWNSTREAM_WEBHOOK_SECRET` | `openssl rand -hex 32` |
| `PUBLIC_BASE_URL` | Your ngrok URL, e.g. `https://abc123.ngrok-free.app` |

### 5. Run

```bash
# Terminal A — Iris
pnpm dev

# Terminal B — mock downstream (until the real one exists)
pnpm mock-downstream

# Terminal C — ngrok (already running from step 3)
```

Or start Iris + mock together:
```bash
pnpm demo   # uses concurrently
```

Verify: `curl https://<ngrok-domain>/health` → `{"ok":true,"name":"iris",...}`

---

## Demo script (< 90 seconds)

### 1. Happy path
```
@iris update TGID 1345 description = "Eiffel Tower lights up after dark"
```
Bot replies with parsed metadata + correlation ID. After ~3 s the mock downstream fires a callback and the message edits to ✅.

### 2. Missing fields
```
@iris update CE 9912
```
Bot replies: "I couldn't extract: **field**, **value**. Try: `@iris update CE 9912 title = 'new title'`"

### 3. Permission denied
Mention `@iris` from a workspace user **not** in `ALLOWED_USER_GROUP_ID`:
Bot responds ephemerally: "🔒 Sorry, Iris is restricted to the *@content-team* group."

---

## Offline testing (no Slack / ngrok needed)

```bash
# Simulate a Slack app_mention directly against Iris
pnpm tsx scripts/send-mention.ts \
  --user U123 \
  --channel C456 \
  --text 'update TGID 1345 description = "Eiffel Tower"'

# Fire a signed webhook callback manually
./scripts/sign-webhook.sh c_01HXXX success "Updated TGID 1345"
```

---

## Environment variables reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `SLACK_BOT_TOKEN` | ✅ | — | Bot OAuth token |
| `SLACK_SIGNING_SECRET` | ✅ | — | Request signing secret |
| `OPENAI_API_KEY` | ✅ | — | OpenAI key |
| `OPENAI_MODEL` | | `gpt-4o` | Model name |
| `ALLOWED_USER_GROUP_ID` | ✅ | — | Slack user group whose members may invoke Iris |
| `DEV_ALLOWED_USER_IDS` | | — | Comma-separated user IDs (only in `DRY_RUN=true`) |
| `DOWNSTREAM_URL` | | `http://localhost:8081/jobs` | Where to POST envelopes |
| `DOWNSTREAM_AUTH_HEADER` | | — | Bearer token for downstream |
| `DOWNSTREAM_WEBHOOK_SECRET` | ✅ | — | HMAC secret shared with downstream |
| `DRY_RUN` | | `false` | Log envelopes without POSTing |
| `PORT` | | `8080` | Local port |
| `PUBLIC_BASE_URL` | ✅ | — | Public ngrok URL (used in `callback_url`) |
| `LOG_LEVEL` | | `info` | pino log level |
| `LLM_TIMEOUT_MS` | | `15000` | OpenAI call timeout |
| `DOWNSTREAM_TIMEOUT_MS` | | `10000` | Downstream POST timeout |

---

## Common gotchas

| Symptom | Fix |
|---|---|
| Slack returns "challenge not responded to" | Iris isn't running or ngrok isn't up — start them before saving the Event URL |
| `signing_secret mismatch` in logs | Wrong `SLACK_SIGNING_SECRET` in `.env` — restart Iris |
| OpenAI 401 | Wrong/missing `OPENAI_API_KEY` |
| Webhook returns 401 | `DOWNSTREAM_WEBHOOK_SECRET` differs between Iris and mock-downstream — restart both |
| Bot replies to itself | We only listen to `app_mention`, so this shouldn't happen — check you haven't also subscribed to `message.channels` |
| `event already processed` | Slack is retrying a duplicate `event_id` — our dedup drops it correctly |

---

## Project structure

```
src/
  config.ts              env loader (Zod, fail-fast)
  logger.ts              pino + pino-pretty
  index.ts               Express entry point
  slack/
    app.ts               Bolt App + ExpressReceiver
    event-dedup.ts       in-memory TTL dedup
    messages.ts          Block Kit message templates
    handlers/
      app-mention.ts     the only Slack event handler
  auth/
    usergroup.ts         boot-time user group load, isAllowed()
  llm/
    schema.ts            Zod schema + OpenAI JSON schema
    prompt.ts            system prompt + few-shot examples
    openai-client.ts     singleton OpenAI client
    parse.ts             LLM call + validation + retry
  downstream/
    envelope.ts          build the outgoing payload
    client.ts            axios POST to downstream
  state/
    correlation-store.ts in-memory Map (correlation_id → ctx)
  webhook/
    verify.ts            HMAC-SHA256 v1:<ts>:<body> verification
    handler.ts           POST /webhook/callback
scripts/
  mock-downstream.ts     local fake consumer (202 → signed callback)
  send-mention.ts        CLI: send fake app_mention to Iris
  sign-webhook.sh        CLI: send signed webhook callback
tests/
  unit/                  33 tests, no network
```

---

## DRY_RUN mode

Set `DRY_RUN=true` in `.env`. Iris will parse and post acks in Slack, but will log the envelope instead of POSTing to downstream. Useful for demoing the parser path without a downstream service. Also lets you set `DEV_ALLOWED_USER_IDS` to bypass the user-group lookup during development.
