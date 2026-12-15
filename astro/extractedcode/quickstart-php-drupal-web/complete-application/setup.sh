#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

echo "Installing system packages needed by Composer..."
docker compose exec -T drupal sh -c 'command -v git > /dev/null && command -v unzip > /dev/null || (apt-get update -qq && apt-get install -y -qq git unzip > /dev/null) && git config --global --add safe.directory "*"'

echo "Downloading Drupal and its modules..."
docker compose exec -T -e COMPOSER_PROCESS_TIMEOUT=1200 drupal composer install --no-interaction

echo "Installing Drupal..."
docker compose exec -T drupal vendor/bin/drush site:install standard --db-url=mysql://drupal:password@drupaldb:3306/drupaldb --site-name="My Drupal Site" --account-name=admin --account-pass=password --account-mail=admin@example.com --yes

echo "Enabling OpenID Connect..."
docker compose exec -T drupal vendor/bin/drush pm:enable openid_connect --yes

echo "Configuring the FusionAuth login client..."
docker compose exec -T drupal vendor/bin/drush config:import --partial --source=/opt/drupal/config/oidc --yes

echo "Creating the home page..."
docker compose exec -T drupal vendor/bin/drush php:script /opt/drupal/content.php

echo "Rebuilding the cache..."
docker compose exec -T drupal vendor/bin/drush cache:rebuild --yes

echo "Setup complete."
