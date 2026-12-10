#!/usr/bin/env bash
# Checks on the running reference deployment that the password of the app role logs in as the app role only,
# and that the selah container holds neither of the other two passwords. It reads the passwords from deploy/.env.
set -euo pipefail

cd "$(dirname "$0")"
set -a
# shellcheck source=/dev/null
. ./.env
set +a

# The host name postgres makes psql connect over the network: PostgreSQL asks no password on the socket and on 127.0.0.1.
login() {
  docker compose exec -T postgres psql "postgres://$1:$SELAH_APP_PASSWORD@postgres:5432/selah" --command 'SELECT 1' 2>&1
}

login selah_app >/dev/null || { echo "selah_app rejected"; exit 1; }
echo "selah_app accepted"
for role in selah_migrator postgres; do
  if output=$(login "$role"); then echo "$role accepted"; exit 1; fi
  grep --quiet "password authentication failed for user \"$role\"" <<<"$output" || { echo "$output"; exit 1; }
  echo "$role rejected"
done

environment=$(docker inspect --format '{{json .Config.Env}}' "$(docker compose ps --quiet selah)")
# A password is the whole value of a variable or the password part of a URL: a host name such as postgres is neither.
held() { grep --quiet --fixed-strings --regexp "=$1\"" --regexp ":$1@" <<<"$environment"; }
if held "$POSTGRES_PASSWORD" || held "$SELAH_MIGRATOR_PASSWORD"; then
  echo "the selah container holds the password of another role"; exit 1
fi
echo "selah holds the password of the app role only"
