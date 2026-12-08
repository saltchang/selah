# Spike: contract-first API with axum, sqlx and openapi-typescript

This spike checks the backend and API stack in the [decision table](https://github.com/saltchang/selah/blob/main/docs/architecture/decisions.md) (web framework, data access, contract-first API) before the skeleton uses it:

1. Cargo crates can enforce the dependency direction of the layers.
2. A test can check the server against a hand-written OpenAPI 3.1 file, with no Rust code generation.
3. sqlx checks each SQL query against the real schema at compile time.
4. The frontend client gets its types from the same OpenAPI file, and a breaking change in the file fails the type check.
5. Argon2id with the OWASP parameters fits the login latency target.

The spike is not product code. It stays on the `spike/api-contract` branch and the `spike-api-contract` tag.

## Layout

| Path | Layer | Contents |
| --- | --- | --- |
| `crates/domain` | Domain | `Song`, `SongTitle` and its rule. Depends on `uuid` and `thiserror` only. |
| `crates/application` | Application | The `SongRepository` port and the `get_song` and `create_song` use cases. Depends on `domain`. |
| `crates/infrastructure` | Infrastructure | `PgSongRepository` with `sqlx::query!`, and the migrator. |
| `crates/api` | Interface | axum routes, response types, errors as RFC 9457 problem details, and `tests/contract.rs`. |
| `openapi/openapi.yaml` | Contract | The two operations and their schemas. |
| `web/` | Frontend | `openapi-typescript` generates `src/schema.d.ts`; `src/client.ts` uses `openapi-fetch`. |

## Run

Requirements: Rust 1.85 or later, Node.js 22 or later, and PostgreSQL 18 server binaries (see the `spike-chinese-search` README for a download). Then:

```sh
PG_BIN=/path/to/postgresql-18/bin spikes/api-contract/run.sh
```

The script makes a temporary cluster in `spikes/api-contract/.run` on `127.0.0.1:55433` (change it with `PORT`), and stops it when it ends. It builds with 2 jobs; set `CARGO_BUILD_JOBS` to change that. The first run takes about 6 minutes, most of it to compile the dependencies.

Steps 3 to 5 change a file, check that the build or the test fails, and then restore the file.

## Result

Observed on 2026-12-03 with Rust 1.100.1, axum 0.8.9, sqlx 0.9.1, jsonschema 0.64.1, openapi-typescript 7.13.0, openapi-fetch 0.17.0 and TypeScript 5.9.3, on a shared Linux host with 6 vCPUs:

```text
## 1. The domain and application crates depend on no framework or database crate
ok: domain
ok: application

## 2. Unit tests, and the contract test against openapi/openapi.yaml
test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.14s
test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s

## 3. A response that breaks the spec fails the contract test
breaks the schema

## 4. A query that does not match the schema does not compile
column "name" does not exist

## 5. The frontend types come from the spec, and a breaking spec change fails the type check
ok: typecheck passes
Property 'title' does not exist on type '{ id: string; name: string; }'

## 6. Argon2id cost on this machine
m=19456 KiB t=2 p=1: p50 34.9 ms, p95 54.7 ms
m=47104 KiB t=1 p=1: p50 55.7 ms, p95 81.7 ms
m=65536 KiB t=3 p=1: p50 179.0 ms, p95 248.5 ms
```

## Findings

1. Cargo enforces the layer rules: `domain` and `application` cannot import `sqlx` or `axum`, because their `Cargo.toml` files do not list them. `cargo tree` checks this in CI.
2. `tests/contract.rs` checks every documented operation: the status code, the content type and the body schema. It found a renamed response field (step 3). The test fails when the spec gets an operation that the test does not call, so the spec and the test stay in step.
3. The contract test found a gap: axum's `Json` extractor answers a malformed body with `400` and `text/plain`, not with problem details. The test `axum_json_rejection_is_plain_text` records this behavior. The product must wrap the extractors so that every error is `application/problem+json`.
4. `sqlx::query!` rejects a query that names a missing column at compile time (step 4). The build needs a database with the schema, or the `.sqlx` query data that `cargo sqlx prepare` writes for offline builds.
5. A renamed field in `openapi.yaml` breaks `tsc` at each place in the frontend that uses the old name (step 5).
6. Argon2id with the OWASP minimum parameters (19 MiB, 2 iterations, 1 lane) takes 54.7 ms at p95. The stronger 64 MiB, 3 iterations setting takes 248.5 ms and uses 64 MiB for each login at the same time, so the product uses the OWASP parameters.

## TypeScript 7

Issue #12 checks whether the frontend can use TypeScript 7. `web/package.json` on this tag uses TypeScript 7.0.2 in place of 5.9.3. `run-ts7.sh` runs step 5 of `run.sh` with it, and needs Node.js 22 or later only. It installs with `npm ci --legacy-peer-deps`, because openapi-typescript declares a peer dependency on `typescript@^5.x` and a plain `npm ci` stops with `ERESOLVE`:

```sh
spikes/api-contract/run-ts7.sh
```

Observed on 2026-12-08 with TypeScript 7.0.2, openapi-typescript 7.13.0 and Node.js 24.13.0:

```text
tsc: Version 7.0.2
## 1. openapi-typescript with TypeScript 7
TypeError: Cannot read properties of undefined (reading 'createKeywordTypeNode')
## 2. tsc 7 on types that openapi-typescript generates with TypeScript 5.9 in a separate directory
ok: typecheck passes
Property 'title' does not exist on type '{ id: string; name: string; }'
```

Findings:

1. openapi-typescript 7.13.0 cannot generate types with TypeScript 7 installed. It builds the output with the compiler API (`ts.factory`), and the `typescript` 7 package has no JavaScript API. Its peer dependency is `typescript@^5.x`.
2. npm cannot nest TypeScript 5.9 under openapi-typescript beside TypeScript 7: an `overrides` entry fails with `ERESOLVE`, because a peer dependency is installed next to the package that needs it.
3. The `@typescript/typescript6` package (6.0.2) gives the compiler API beside TypeScript 7, but with it installed as `typescript`, `npx tsc` runs 6.0.3, not 7.
4. `tsc` 7 checks the types that openapi-typescript generates with TypeScript 5.9 in a separate directory, and fails on a renamed field, as `tsc` 5.9 does.
