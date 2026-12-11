# 發行版

維運者從 GitHub 的發行版取得帶版本號的 image 與參考部署的檔案，並在部署前驗證 image 由本 repo 的 CI 建置與簽署。

## Sub-features

- `release.pr`：`feat` 或 `fix` 的 commit 合併進 `main` 後，release-please 開出或更新 release PR，內容有新的版本號與 `CHANGELOG.md`，維護者核准它的 CI run 後，五個 required check 都有結果。
- `release.tag`：release PR 合併後，發行版的 image tag `X.Y.Z` 指向該 commit 在 `main` 上建置的 image，digest 相同。
- `release.platforms`：發行版的 image 有 `linux/amd64` 與 `linux/arm64`。
- `release.verify`：`verify-release.sh` 驗證發行版的 image 的 cosign 簽章、SBOM 的 attestation 與 build provenance。
- `release.assets`：發行版附上 `selah-deploy-X.Y.Z.tar.gz` 與 CycloneDX SBOM；壓縮檔中的 `compose.yaml` 以 `X.Y.Z` 與 digest 釘選 image。
- `release.notes`：Release notes 列出新增的 migration、支援的 PostgreSQL 主要版本、能直接升級的最舊發行版，以及以 image 回退時能回到的最舊發行版。

## How to get to it (user POV)

開啟 <https://github.com/saltchang/selah/releases>，下載發行版附的 `selah-deploy-X.Y.Z.tar.gz`，再照[自架指南](../self-hosting/README.md#安裝)解開並執行 `./verify-release.sh X.Y.Z`。

## Driving it with verify-selah

Preconditions:

- 本 repo 至少有一個公開的發行版。`$VERSION` 是它的版本號，如 `0.2.0`，`$TAG` 是 `v$VERSION`。
- 有 [cosign](https://docs.sigstore.dev/cosign/system_config/installation/) 3 以上、Docker 的 `buildx`，以及登入 GitHub 的 `gh`。

Scenario：

- **驗證 image**：執行 `deploy/verify-release.sh "$VERSION"; echo "exit $?"`。輸出 `signature: verified`、`https://slsa.dev/provenance/v1: verified` 與 `https://cyclonedx.org/bom: verified` 三列，`exit` 後的數字是 0。
- **兩個平台**：執行 `docker buildx imagetools inspect --raw "ghcr.io/saltchang/selah:$VERSION" | jq -r '.manifests[].platform | .os + "/" + .architecture'`。輸出 `linux/amd64` 與 `linux/arm64` 兩列。
- **不重新建置**：執行 `gh api repos/saltchang/selah/commits/$TAG --jq .sha` 取得 commit，再以 `docker buildx imagetools inspect --format '{{json .Manifest}}'` 讀 `ghcr.io/saltchang/selah:$VERSION` 與 `ghcr.io/saltchang/selah:<commit>` 的 `digest`。兩個 digest 相同。
- **Compose 檔釘選版本**：執行 `gh release download "$TAG" --pattern 'selah-deploy-*.tar.gz' --output - | tar --extract --gzip --to-stdout --wildcards '*/compose.yaml' | grep 'image: ${SELAH_IMAGE'`。輸出的 image 是 `ghcr.io/saltchang/selah:$VERSION@sha256:` 開頭。
- **Release notes**：執行 `gh release view "$TAG" --json body,isPrerelease --jq '.isPrerelease, .body'`。`0.x` 的發行版是 `true`；內文有 `## 升級` 一節，列出 migration、`支援的 PostgreSQL 主要版本：18 與 19。`，以及能升級與回退的最舊發行版。
- **升級限制的計算**：執行 `deploy/release-notes.test.sh`。輸出 `release-notes.sh: every test passed`。
- **Release PR 的檢查**：照[發版](../architecture/operations.md#發版)的步驟在 release PR 核准 CI run，等 run 結束，再開啟 release PR 的 Checks 分頁。`quick`、`backend`、`frontend`、`image` 與 `security` 都有結果，它們來自 `pull_request` 的 CI run。Release PR 第一次核准的 run 中，`backend`、`image` 與 `security` 有執行，不是 skipped。
- **已簽署與已 attest 的判斷**：執行 `deploy/release-signed.test.sh`。輸出 `release-signed.sh, verify-release.sh: every test passed`。

## Gotchas

- `gh attestation verify` 需要登入 GitHub。沒有登入時，「驗證 image」在簽章之後失敗，看起來像 attestation 不存在。
- 發行版在 CI 的 `release` job 完成前是 draft。Draft 的發行版沒有附件，而且 `gh release view` 只對有寫入權限的帳號顯示它。
- Sigstore 的 Rekor 回 `500` 時，`release` job 失敗，發行版停在 draft，發行版的 scenario 失敗。處理見[發版](../architecture/operations.md#發版)。
- Repo 的 Actions 設定不允許 GitHub Actions 建立 PR 時，`release-please` job 失敗，沒有 release PR，「Release PR 的檢查」失敗。
