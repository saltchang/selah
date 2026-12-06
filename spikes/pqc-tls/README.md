# Spike: post-quantum key exchange in TLS

This spike answers one question for the post-quantum cryptography row of the [decision table](https://github.com/saltchang/selah/blob/main/docs/architecture/decisions.md):
do TLS connections to and from a selah deployment use the hybrid post-quantum key exchange `X25519MLKEM768` (X25519 with ML-KEM-768, FIPS 203) with default settings, and can a client without post-quantum support still connect?

The spike is not product code. It stays on the `spike/pqc-tls` branch and the `spike-pqc-tls` tag.

## What it checks

| Connection | Server | Client |
| --- | --- | --- |
| Inbound (a client to the reverse proxy) | Caddy with default TLS settings | OpenSSL `s_client` with default groups, then with `-groups X25519` only |
| Outbound (the API server to SMTP, S3 or PostgreSQL) | Caddy with default TLS settings | `client/`: rustls 0.23 with the `aws_lc_rs` and `prefer-post-quantum` features |

Caddy is the reverse proxy in the self-hosting guide.

## Run

Requirements: a Caddy binary, OpenSSL 3.5 or later, Rust with Cargo, a C compiler, and Bash. The spike used Caddy 2.11.9, OpenSSL 3.5.9, Rust 1.100.1, rustls 0.23.48 and aws-lc-rs 1.19.0:

```sh
curl -L -o caddy.tar.gz https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_linux_amd64.tar.gz
tar xzf caddy.tar.gz caddy
CADDY=$PWD/caddy spikes/pqc-tls/run.sh
```

The script starts Caddy on `127.0.0.1:58443` (change it with `PORT`) with a local certificate authority in `spikes/pqc-tls/.run`, and stops Caddy when it ends. The first run compiles the Rust client, which takes about 1 minute.

## Result

Observed on 2026-12-04.

```text
v2.11.9 h1:bhZtcRKQOq0fuLvEgCdPYvUxXyGn9kzjG4lh2332DTE=
## Inbound: OpenSSL client to Caddy, default groups
OpenSSL 3.5.9 29 Sep 2026 (Library: OpenSSL 3.5.9 29 Sep 2026)
Negotiated TLS1.3 group: X25519MLKEM768
New, TLSv1.3, Cipher is TLS_AES_128_GCM_SHA256
Verify return code: 0 (ok)
## Inbound: a client without post-quantum support still connects
Peer Temp Key: X25519, 253 bits
Verify return code: 0 (ok)
## Outbound: rustls client (aws-lc-rs, prefer-post-quantum) to Caddy
rustls negotiated group: X25519MLKEM768
```

1. Caddy negotiates `X25519MLKEM768` with a client that offers it. Caddy needs no setting for this.
2. A client that offers only `X25519` still connects.
3. rustls with the `aws_lc_rs` and `prefer-post-quantum` features negotiates `X25519MLKEM768`. The client builds without CMake.

## Not checked

- Reverse proxies other than Caddy, and the TLS between the API server and PostgreSQL.
- Post-quantum signatures. The certificates in this spike use ECDSA.
