#!/usr/bin/env bash
# Sets the production env of the Leash Vercel project with the Vercel CLI (log in first: `vercel login`).
#   NETWORK=testnet, and WRITE_TOKEN: reused from .env's LIVE_WRITE_TOKEN, or generated (--rotate forces a new one).
# The token goes to Vercel over stdin and into .env (mode 600); it is never printed.
# DATABASE_URL comes from the Neon integration (Vercel Storage tab), which needs you to accept Neon's terms.
# Usage: scripts/vercel-env.sh [--rotate]   (VERCEL_PROJECT / VERCEL_SCOPE override the defaults)
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="${VERCEL_PROJECT:-leash}"
SCOPE="${VERCEL_SCOPE:-nehaiqoo-sources-projects}"
V=(vercel --scope "$SCOPE")
ENV_FILE=.env

touch "$ENV_FILE" && chmod 600 "$ENV_FILE"
token="$(grep -E '^LIVE_WRITE_TOKEN=' "$ENV_FILE" | tail -1 | cut -d= -f2- || true)"
if [ "${1:-}" = "--rotate" ] || [ -z "$token" ]; then
  token="$(openssl rand -hex 24)"
  grep -vE '^LIVE_WRITE_TOKEN=' "$ENV_FILE" > "$ENV_FILE.tmp" || true
  printf 'LIVE_WRITE_TOKEN=%s\n' "$token" >> "$ENV_FILE.tmp"
  mv "$ENV_FILE.tmp" "$ENV_FILE" && chmod 600 "$ENV_FILE"
  echo "• new WRITE_TOKEN generated and saved to $ENV_FILE as LIVE_WRITE_TOKEN"
else
  echo "• reusing LIVE_WRITE_TOKEN from $ENV_FILE"
fi

printf '%s' testnet | "${V[@]}" env add NETWORK --environment production --type config -p "$PROJECT" --force >/dev/null 2>&1
echo "• NETWORK=testnet set"
printf '%s' "$token" | "${V[@]}" env add WRITE_TOKEN --environment production --type secret -p "$PROJECT" --force >/dev/null 2>&1
echo "• WRITE_TOKEN set (secret)"

if "${V[@]}" env ls --environment production -p "$PROJECT" 2>/dev/null | grep -qE '^\s*DATABASE_URL\s'; then
  echo "• DATABASE_URL present"
else
  echo "! DATABASE_URL missing: add Neon in the Vercel dashboard (project → Storage), then redeploy"
fi
