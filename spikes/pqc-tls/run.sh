#!/usr/bin/env bash
# Checks that TLS 1.3 connections to and from a selah deployment use the hybrid
# post-quantum key exchange X25519MLKEM768 with default settings.
set -euo pipefail

cd "$(dirname "$0")"
: "${CADDY:?set CADDY to the path of a caddy binary}"
export PORT="${PORT:-58443}"
export RUN_DIR="$PWD/.run"
mkdir -p "$RUN_DIR"

"$CADDY" version
"$CADDY" run --config Caddyfile --adapter caddyfile >"$RUN_DIR/caddy.log" 2>&1 &
caddy_pid=$!
trap 'kill "$caddy_pid" 2>/dev/null || true' EXIT

ca="$RUN_DIR/caddy/pki/authorities/local/root.crt"
for _ in $(seq 1 50); do
  if [ -f "$ca" ] && openssl s_client -connect "127.0.0.1:$PORT" -servername localhost \
    -CAfile "$ca" </dev/null >/dev/null 2>&1; then break; fi
  sleep 0.2
done

echo "## Inbound: OpenSSL client to Caddy, default groups"
openssl version
openssl s_client -connect "127.0.0.1:$PORT" -servername localhost -CAfile "$ca" \
  </dev/null 2>/dev/null | grep -E 'Negotiated TLS1.3 group|^Verify return code|^New,'

echo "## Inbound: a client without post-quantum support still connects"
openssl s_client -connect "127.0.0.1:$PORT" -servername localhost -CAfile "$ca" \
  -groups X25519 </dev/null 2>/dev/null | grep -E 'Negotiated TLS1.3 group|Peer Temp Key|^Verify return code'

echo "## Outbound: rustls client (aws-lc-rs, prefer-post-quantum) to Caddy"
cargo run --quiet --release --manifest-path client/Cargo.toml -- \
  "127.0.0.1:$PORT" localhost "$ca"
