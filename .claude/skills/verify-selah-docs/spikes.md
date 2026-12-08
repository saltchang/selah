# Rerun a spike

Each spike is on a tag `spike-<name>` with a README at `spikes/<name>/README.md`. The Spike column of `docs/architecture/decisions.md` links to it. A tag that reruns another spike, such as `spike-pdfjs-csp`, keeps that spike's folder: take the folder from the link, and the script to run from the README.

1. Add a detached worktree for the tag in your scratch directory:

   ```sh
   git worktree add --detach "$SCRATCH/spike-<name>" spike-<name>
   ```

2. Read `spikes/<name>/README.md` in that worktree. It gives the requirements, the command and the observed result.
3. PostgreSQL binaries: the `chinese-search` and `api-contract` spikes need `PG_BIN`. The `chinese-search` README records results for 18.7 and 19.0; for 19.0 use `19.0.0` in the commands below, with checksum `ec7044fb9e2f1126383a869e463c8028d403d161c6a4a88501f43ca64112b623`. Download them once into the tools directory, as the `chinese-search` README shows:

   ```sh
   cd "$TOOLS" && f=postgresql-18.7.0-x86_64-unknown-linux-gnu.tar.gz \
     && curl -LO "https://github.com/theseus-rs/postgresql-binaries/releases/download/18.7.0/$f" \
     && echo "53ca01952cb581145e4fb16b6b3b675da345a82879f350707b9f65863a0642f4  $f" | sha256sum -c - \
     && tar xzf "$f"
   PG_BIN=$TOOLS/postgresql-18.7.0-x86_64-unknown-linux-gnu/bin
   ```

4. Run the spike under a memory cap, with its output saved as evidence:

   ```sh
   cd "$SCRATCH/spike-<name>" && CARGO_BUILD_JOBS=1 PG_BIN=$PG_BIN systemd-run --user --scope -q -p MemoryMax=2000M -p MemorySwapMax=0 -- \
     spikes/<name>/run.sh 2>&1 | tee "$EVIDENCE/spike-<name>.txt"
   ```

5. The `pqc-tls` spike needs no PostgreSQL. It needs a Caddy binary in `CADDY`, as its README shows; download it once into the tools directory.

Watch for:

- Each `run.sh` uses its own port (`55432` for `chinese-search`, `55433` for `api-contract`); set `PORT` when that port is taken.
- `api-contract` needs `CARGO_BUILD_JOBS=1` and a 2000M cap: with 2 jobs, or with 1500M, step 2 or step 4 hits the cap. The first build takes about 10 minutes; `offline-pwa` downloads Chromium for Playwright when it is missing.
- Latencies differ from machine to machine. Compare the shape of the result (which approach uses the index, which step fails as expected), not the exact milliseconds.
- The memory cap stopped the run when the output ends with `Terminated`, exit code 137 or 143, or the journal shows `oom-kill` for the scope. Rerun with a smaller job, not a higher cap.
