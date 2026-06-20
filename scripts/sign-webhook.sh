#!/usr/bin/env bash
# Fire a signed webhook callback to Iris locally.
# Usage: ./scripts/sign-webhook.sh <correlation_id> <status> [message]
#
# Examples:
#   ./scripts/sign-webhook.sh c_01HXXX success "Updated TGID 1345 description"
#   ./scripts/sign-webhook.sh c_01HXXX failure "Entity not found"

set -euo pipefail

CORRELATION_ID="${1:-c_TEST}"
STATUS="${2:-success}"
MESSAGE="${3:-Test message from sign-webhook.sh}"
PORT="${PORT:-8080}"

if [[ -f .env ]]; then
  export $(grep -v '^#' .env | grep -v '^\s*$' | xargs)
fi

SECRET="${DOWNSTREAM_WEBHOOK_SECRET:-}"
if [[ -z "$SECRET" ]]; then
  echo "Error: DOWNSTREAM_WEBHOOK_SECRET not set in .env" >&2
  exit 1
fi

PAYLOAD=$(printf '{"correlation_id":"%s","status":"%s","message":"%s"}' \
  "$CORRELATION_ID" "$STATUS" "$MESSAGE")

TIMESTAMP=$(date +%s)
SIGNING_PAYLOAD="v1:${TIMESTAMP}:${PAYLOAD}"

SIGNATURE="v1=$(echo -n "$SIGNING_PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $2}')"

echo "[sign-webhook] POSTing to http://localhost:${PORT}/webhook/callback"
echo "[sign-webhook]   correlation_id=${CORRELATION_ID} status=${STATUS}"
echo ""

curl -s -w "\n\nHTTP %{http_code}\n" \
  -X POST "http://localhost:${PORT}/webhook/callback" \
  -H "Content-Type: application/json" \
  -H "X-Signature: ${SIGNATURE}" \
  -H "X-Timestamp: ${TIMESTAMP}" \
  -d "$PAYLOAD"
