#!/usr/bin/env bash

# set your reactor key before running this test, for example:
# export FUSIONAUTH_LICENSE_KEY='RNrXb56Mp' && ./test.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
COMPOSE_DIR="$PROJECT_DIR/fusionauth"
READINESS_TIMEOUT=300
WORK_DIR="$(mktemp -d)"

FAKE_PORT=3100
FAKE_CONNECTOR_URL="http://fake-aws-lambda:3100/"
FAKE_AUTH_HEADER="2687EE95-AF19-4CE6-A8BD-963139DED32E"
FAKE_LOGIN_ID="test@example.com"
FAKE_PASSWORD="Password1!"
FAKE_COGNITO_PORT=3200
FAKE_COGNITO_URL="http://localhost:$FAKE_COGNITO_PORT"
FAKE_USER_POOL_ID="eu-north-1_TESTPOOL"
FAKE_AWS_ACCESS_KEY_ID="test-access-key-id"
FAKE_AWS_SECRET_ACCESS_KEY="test-secret-access-key"
FA_API_KEY="this_really_should_be_a_long_random_alphanumeric_value_but_this_still_works"
FA_APPLICATION_ID="e9fdb985-9173-4e01-9d73-ac2d60d1dc8e"
FA_TENANT_ID="d7d09513-a3f5-401c-9685-34ab6c552453"

cleanup() {
  status=$?
  if [ "${status:-0}" -ne 0 ]; then (cd "$COMPOSE_DIR" && docker compose logs --tail 80 2>&1) || true; fi
  docker stop fakes 2>/dev/null || true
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
docker run --rm -v "$PROJECT_DIR/slowMigration":/slowMigration:ro -v "$PROJECT_DIR/bulkMigration":/bulkMigration:ro -v "$SCRIPT_DIR":/tests:ro node:26 sh -c "node --check /slowMigration/index.js && node --check /bulkMigration/import.mjs && node --check /tests/fakeAwsLambda.mjs && node --check /tests/fakeCognito.mjs && node --check /tests/slowMigration.spec.js && node --check /tests/bulkMigration.spec.js"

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

echo "Checking for running FusionAuth containers..."
if [ -n "$(docker ps -q --filter "name=^faDb$" --filter "name=^fa$")" ]; then
  echo "fa or faDb is already running. Stop it first." >&2
  exit 1
fi

echo "Removing leftovers from previous runs..."
(cd "$COMPOSE_DIR" && docker compose down -v 2>/dev/null || true)
docker rm -f fakes 2>/dev/null || true
docker rm -f playwright-test 2>/dev/null || true

echo "Starting FusionAuth (licensed)..."
(cd "$COMPOSE_DIR" && docker compose -f docker-compose.yml -f "$WORK_DIR/license.yml" up -d)

wait_for "FusionAuth" fusionauth_ready

echo "Starting fakes..."
FAKE_NET="$(docker inspect fa --format '{{range $net, $_ := .NetworkSettings.Networks}}{{$net}}{{end}}')"
docker run -d --network "$FAKE_NET" --name fakes --network-alias fake-aws-lambda --rm \
  -p "$FAKE_PORT:$FAKE_PORT" -p "$FAKE_COGNITO_PORT:$FAKE_COGNITO_PORT" \
  -v "$SCRIPT_DIR":/app:ro -w /app \
  -e FAKE_PORT="$FAKE_PORT" -e FAKE_AUTH_HEADER="$FAKE_AUTH_HEADER" \
  -e FAKE_LOGIN_ID="$FAKE_LOGIN_ID" -e FAKE_PASSWORD="$FAKE_PASSWORD" \
  -e FAKE_APPLICATION_ID="$FA_APPLICATION_ID" \
  -e FAKE_COGNITO_PORT="$FAKE_COGNITO_PORT" -e FAKE_USER_POOL_ID="$FAKE_USER_POOL_ID" \
  -e FAKE_AWS_ACCESS_KEY_ID="$FAKE_AWS_ACCESS_KEY_ID" -e FAKE_AWS_SECRET_ACCESS_KEY="$FAKE_AWS_SECRET_ACCESS_KEY" \
  node:26 sh -c "node fakeAwsLambda.mjs & node fakeCognito.mjs & wait"
wait_for "fake Lambda" curl -s -o /dev/null "http://localhost:$FAKE_PORT/"
wait_for "fake Cognito" curl -s -o /dev/null "http://localhost:$FAKE_COGNITO_PORT/__calls"

echo "Running Playwright migration tests..."
PLAYWRIGHT_STATUS=0
docker run --network host --name playwright-test --rm -e NODE_PATH=/usr/lib/node_modules \
  -e FA_API_KEY="$FA_API_KEY" -e FA_APPLICATION_ID="$FA_APPLICATION_ID" -e FA_TENANT_ID="$FA_TENANT_ID" \
  -e FAKE_PORT="$FAKE_PORT" -e FAKE_CONNECTOR_URL="$FAKE_CONNECTOR_URL" -e FAKE_AUTH_HEADER="$FAKE_AUTH_HEADER" \
  -e FAKE_LOGIN_ID="$FAKE_LOGIN_ID" -e FAKE_PASSWORD="$FAKE_PASSWORD" \
  -e FAKE_COGNITO_URL="$FAKE_COGNITO_URL" -e FAKE_USER_POOL_ID="$FAKE_USER_POOL_ID" \
  -e FAKE_AWS_ACCESS_KEY_ID="$FAKE_AWS_ACCESS_KEY_ID" -e FAKE_AWS_SECRET_ACCESS_KEY="$FAKE_AWS_SECRET_ACCESS_KEY" \
  -v "$SCRIPT_DIR/slowMigration.spec.js":/tests/slowMigration.spec.js -v "$SCRIPT_DIR/bulkMigration.spec.js":/tests/bulkMigration.spec.js \
  -v "$PROJECT_DIR/bulkMigration":/bulk:ro -v "$WORK_DIR":/work \
  mcr.microsoft.com/playwright:v1.62.0 bash -c "npm install -g @playwright/test@1.62.0 && cd /tests && playwright test --workers=1" || PLAYWRIGHT_STATUS=$?

echo "Fakes request log:"
docker logs fakes 2>&1 || true

if [ "$PLAYWRIGHT_STATUS" -ne 0 ]; then exit "$PLAYWRIGHT_STATUS"; fi

echo "Migration tests passed."
