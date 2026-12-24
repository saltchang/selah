---
name: verify-selah
description: Verify the selah app the way a user and an operator reach it - start `selah serve` with its own PostgreSQL, open the web client in headless Chromium, call the HTTP and metrics ports, and send signals. Use when a change touches the backend, the web client, the image or the configuration, or a scenario in docs/features/ says to open a page, call an endpoint or run `selah serve`.
---

# Verify selah

selah is one binary, `selah serve`. It serves the web client and the HTTP API on one port and Prometheus metrics on a second port, and it needs PostgreSQL. The behaviour to check is in the scenarios under [docs/features/](../../../docs/features/README.md).

Paths below are relative to the root of the worktree under test. `$SKILL` is `.claude/skills/verify-selah`. `$EVIDENCE` is the absolute path of the evidence directory (see [Evidence](#evidence)); `pnpm --filter web` runs in `frontend/apps/web/`, so a relative path lands there. `$STATE` is a new directory outside the repo for this run's database and log, such as `~/.cache/verify-selah/run-$$`. Its path must stay under about 90 characters, because PostgreSQL puts its socket there.

The commands use `systemd-run --user --scope` to cap memory. On a machine without systemd, run the same command without the `systemd-run ... --` prefix.

## Launch

The README's `docker compose` command also starts selah, on ports 8080 and 9090. Use it where Docker is installed. The steps below need no Docker and let two copies run side by side on other ports.

1. Set `PG_BIN` to a directory with the PostgreSQL 19 `initdb`, `pg_ctl` and `createdb`. The tools directory of `verify-selah-docs` has them after its [spikes.md](../verify-selah-docs/spikes.md) setup:

   ```sh
   PG_BIN=~/.cache/verify-selah-docs/postgresql-19.0.0-x86_64-unknown-linux-gnu/bin
   ```

2. Build the web client and the server. `SELAH_COMMIT` puts the commit under test into the metrics, so the health check can tell builds apart:

   ```sh
   pnpm install --frozen-lockfile && pnpm --filter web build
   SELAH_COMMIT=$(git rev-parse HEAD) systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -- \
     cargo build --release --locked --bin selah
   ```

3. Download Mailpit, the test SMTP server, once:

   ```sh
   MAILPIT_BIN=~/.cache/verify-selah/mailpit-1.34.1/mailpit
   mkdir -p "${MAILPIT_BIN%/*}" && curl -sSL https://github.com/axllent/mailpit/releases/download/v1.34.1/mailpit-linux-amd64.tar.gz \
     | tar -xz -C "${MAILPIT_BIN%/*}" mailpit
   ```

4. Start PostgreSQL in `$STATE` and selah in the background. The arguments after `$STATE` are the HTTP, metrics, PostgreSQL, SMTP, Mailpit API and mock Google ports, with these defaults:

   ```sh
   MAILPIT_BIN=$MAILPIT_BIN $SKILL/scripts/start.sh "$STATE" 18080 19090 15432 11025 18025 18090
   ```

   With `MAILPIT_BIN` set, the script starts Mailpit and configures selah's `smtp` to send to it. Without it, selah has no SMTP configuration and offers no sign-in link.

   The script creates the migration role `selah_migrator` and the app role `selah_app`, runs `selah migrate`, loads `deploy/seed.sql` (5,000 music works with 4 versions each), then starts `selah serve` as the app role. It also writes `$STATE/create-admin`, which runs `selah create-admin` against this database with `http.public_url` set to `http://localhost` and the HTTP port, because a passkey cannot belong to an IP address. Open the web client at `localhost`, not at `127.0.0.1`. It starts `frontend/apps/web/e2e/oidc-mock.ts` on the mock Google port as a mock of Google, and configures `selah serve` to sign in with it; the log is `$STATE/oidc-mock.log`. It sets `auth.require_mfa` to `false`, so that an administrator signs in with a password alone. Set `SELAH_REQUIRE_MFA=true` before the script to start a server that requires MFA. It is ready when the script prints `{"checks":{"database":"pass"}}`. selah writes its log to `$STATE/selah.jsonl` and its process ID to `$STATE/selah.pid`.

## Health check

Read-only. Both must hold before you drive:

- `ss -ltnp 'sport = :18080'` shows the process ID in `$STATE/selah.pid`.
- `curl -s http://127.0.0.1:19090/metrics | grep selah_build_info` shows `commit="<git rev-parse HEAD>"`.

## Drive

| What a scenario asks | Command |
| --- | --- |
| Open the web client, set a password, sign in with a password and with a sign-in link, check CSP violations and a11y | `SELAH_URL=http://localhost:18080 SELAH_MAILPIT_URL=http://127.0.0.1:18025 SELAH_CREATE_ADMIN="$STATE/create-admin" systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 -- pnpm e2e` |
| Check that administrators and editors must use MFA | Launch with `SELAH_REQUIRE_MFA=true`, then run the E2E command above with `SELAH_REQUIRE_MFA=true` and `SELAH_PSQL` as [docs/features/README.md](../../../docs/features/README.md) shows. Playwright then runs only `e2e/mfa.spec.ts` |
| Get a setup link for an administrator | `"$STATE/create-admin" --email <email>` prints `http://localhost:18080/setup-password#token=<token>` |
| Call the API as a signed-in member | Set a password and sign in with `curl` as [identity.md](../../../docs/features/identity.md) shows, then send the cookie in a header: `curl -sS -D - -H "Cookie: __Host-selah_session=<value>" http://localhost:18080/<path>` |
| See the web client as a visitor | `pnpm --filter web exec playwright screenshot --browser chromium --lang zh-Hant-TW --wait-for-selector "main form" --full-page http://localhost:18080/ "$EVIDENCE/sign-in.png"` |
| See a page as a signed-in member | `pnpm e2e` saves the session of `e2e@selah.test` in `frontend/apps/web/test-results/member-session.json`. Add `--load-storage frontend/apps/web/test-results/member-session.json` to `playwright screenshot`, with `--wait-for-selector "main blockquote"` for the home page, or `--wait-for-selector "main li"` for the music work list at `/search` |
| Request a path and read the status, headers and body | `curl -sS -D - http://localhost:18080/<path>` |
| Read the mails that selah sent | `curl -sS http://127.0.0.1:18025/api/v1/messages`, then `curl -sS http://127.0.0.1:18025/api/v1/message/<ID>` for one mail's `Text` |
| Make the SMTP service fail, then recover | `kill -TERM $(cat "$STATE/mailpit.pid")`, then start Mailpit again with the command in `scripts/start.sh` and write its process ID to `$STATE/mailpit.pid` |
| Read the metrics | `curl -sS http://127.0.0.1:19090/metrics` |
| Stop or start PostgreSQL | `$PG_BIN/pg_ctl --pgdata "$STATE/pg" --mode fast stop` or `$PG_BIN/pg_ctl --pgdata "$STATE/pg" --log "$STATE/postgres.log" --wait start` |
| Send the termination signal to selah | `kill -TERM $(cat "$STATE/selah.pid")` |
| Run `selah serve` with other configuration | `env -i PATH="$PATH" SELAH_<KEY>=<value> target/release/selah serve; echo "exit $?"`, with `SELAH_HTTP__ADDR` and `SELAH_METRICS__ADDR` on free ports and `SELAH_AUTH__TOTP_KEY` from `target/release/selah generate-key` |
| Read the log | `cat "$STATE/selah.jsonl"`, one JSON object per line |

Configuration keys map to environment variables as `SELAH_<SECTION>__<KEY>`, such as `SELAH_DATABASE__URL`. `pnpm e2e` writes failures to `frontend/apps/web/test-results/`.

## Evidence

Write evidence to the directory the caller names, or by default to `.s10x/evidence/` in the worktree.

- For each `curl`, save the command and its full output, headers included, in the scenario's text file.
- For the web client, save the screenshot and the `pnpm e2e` output as `e2e.txt`. Read the screenshot to judge what the user sees.
- For a signal or a PostgreSQL stop, save each command and its output in order, with the time of each step from `date +%T.%N`.
- Save the server log: `$SKILL/scripts/stop.sh` copies `selah.jsonl` into the evidence directory when you pass it.

## Cleanup

```sh
$SKILL/scripts/stop.sh "$STATE" "$EVIDENCE"
```

It sends the termination signal to the selah process in `$STATE/selah.pid` and waits for it to exit, stops Mailpit and the PostgreSQL in `$STATE` and deletes `$STATE`. Stop any `selah serve` you started by hand with `kill` and its process ID. Keep `target/`, `node_modules/` and the evidence.
