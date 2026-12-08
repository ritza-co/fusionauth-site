#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
COMPOSE_DIR="$PROJECT_DIR/fusionauth"
READINESS_TIMEOUT=300
WORK_DIR="$(mktemp -d)"

cleanup() {
  status=$?
  if [ "${status:-0}" -ne 0 ]; then (cd "$COMPOSE_DIR" && docker compose logs --tail 80 2>&1) || true; fi
  cd "$COMPOSE_DIR" && docker compose down -v 2>/dev/null || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

wait_for() {
  local description="$1"; shift
  local deadline=$(( SECONDS + READINESS_TIMEOUT ))
  until "$@" > /dev/null 2>&1; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "Timed out after ${READINESS_TIMEOUT}s waiting for ${description}." >&2
      return 1
    fi
    echo "  Waiting for ${description}..."
    sleep 5
  done
  echo "${description} is ready."
}

fusionauth_ready() {
  curl -sfL http://localhost:9011/admin/ 2>/dev/null | grep "<title>Login" > /dev/null
}

echo "Validating docker compose config..."
(cd "$COMPOSE_DIR" && docker compose config > /dev/null)

echo "Checking Lambda syntax..."
docker run --rm -v "$PROJECT_DIR/resources":/app:ro -w /app node:22 node --check index.js

# Connectors need a paid plan. The test requires a license and fails without one.
# Provide the license in the shell environment variable FUSIONAUTH_LICENSE_KEY.
if [ -z "${FUSIONAUTH_LICENSE_KEY:-}" ]; then
  echo "FUSIONAUTH_LICENSE_KEY is not set. Set FUSIONAUTH_LICENSE_KEY to a valid FusionAuth license key and rerun the test." >&2
  exit 1
fi

echo "Injecting license from environment..."
cp "$COMPOSE_DIR/kickstart.json" "$WORK_DIR/kickstart.json"
python3 - "$WORK_DIR/kickstart.json" <<'PY'
import json, os, sys
p = sys.argv[1]
k = json.load(open(p))
k['licenseId'] = os.environ['FUSIONAUTH_LICENSE_KEY']
json.dump(k, open(p, 'w'), indent=2)
PY
cat > "$WORK_DIR/license.yml" <<EOF
services:
  fusionauth:
    volumes:
      - $WORK_DIR/kickstart.json:/usr/local/fusionauth/kickstart/kickstart.json:ro
EOF

echo "Starting FusionAuth (licensed)..."
(cd "$COMPOSE_DIR" && docker compose -f docker-compose.yml -f "$WORK_DIR/license.yml" up -d)

wait_for "FusionAuth" fusionauth_ready
echo "Licensed boot OK. Add Connector/Lambda assertions here as the v3 port lands."
