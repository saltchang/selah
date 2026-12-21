# 發行版

維運者從 GitHub 的發行版取得帶版本號的 image 與參考部署的檔案，並在部署前驗證 image 由本 repo 的 CI 建置與簽署。每個發行版先在 beta channel；維護者在 beta 環境驗收後，把同一個 image promote 到 stable channel，所以教會只安裝驗收過的版本。

## Sub-features

- `release.pr`：`feat` 或 `fix` 的 commit 合併進 `main` 後，release-please 開出或更新 release PR，內容有新的版本號與 `CHANGELOG.md`，維護者核准它的 CI run 後，每個 required check 都有結果。
- `release.tag`：release PR 合併後，發行版的 image tag `X.Y.Z` 與 `beta` 指向該 commit 在 `main` 上建置的 image，digest 相同；GitHub Release 標為 Pre-release。
- `release.beta`：維護者執行 `deploy-beta` workflow 並輸入版本號後，CI 建立一筆 `environment` 為 `beta`、指向該版本 digest 的 Deployment；beta 環境回報 Deployment status 後，`deploy` workflow 比對 digest 並執行 smoke。
- `release.promote`：維護者執行 `promote` workflow 並輸入版本號後，`stable`、`X.Y` 與 `X` 指向該版本的 digest，GitHub Release 沒有 Pre-release 標記並設為 Latest，`verify-release.sh stable` 通過。
- `release.promote-refuse`：版本沒有成功的 beta Deployment，或比目前的 stable 版舊時，`promote` workflow 寫出原因並失敗，不移動任何 tag。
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
- **兩個平台，不重新建置**：執行 `docker buildx imagetools inspect --raw "ghcr.io/saltchang/selah:$VERSION" | jq -r '.manifests[].platform | .os + "/" + .architecture'`。輸出 `linux/amd64` 與 `linux/arm64` 兩列。再執行 `gh api repos/saltchang/selah/commits/$TAG --jq .sha` 取得 commit，以 `docker buildx imagetools inspect --format '{{json .Manifest}}'` 讀 `ghcr.io/saltchang/selah:$VERSION` 與 `ghcr.io/saltchang/selah:<commit>` 的 `digest`。兩個 digest 相同。
- **Compose 檔釘選版本**：執行 `gh release download "$TAG" --pattern 'selah-deploy-*.tar.gz' --output - | tar --extract --gzip --to-stdout --wildcards '*/compose.yaml' | grep 'image: ${SELAH_IMAGE'`。輸出的 image 是 `ghcr.io/saltchang/selah:$VERSION@sha256:` 開頭。
- **Release notes**：執行 `gh release view "$TAG" --json body,isPrerelease --jq '.isPrerelease, .body'`。還沒 promote 的發行版是 `true`；內文有 `## 升級` 一節，列出 migration、`支援的 PostgreSQL 主要版本：18 與 19。`，以及能升級與回退的最舊發行版。
- **Release PR 的檢查**：照[發版](../architecture/operations.md#發版)的步驟在 release PR 核准 CI run，等 run 結束，再開啟 release PR 的 Checks 分頁。`quick-check`、`backend-check`、`frontend-check`、`ui-check`、`image-check` 與 `security-check` 都有結果，它們來自 `pull_request` 的 CI run。Release PR 第一次核准的 run 中，`backend-check`、`image-check` 與 `security-check` 有執行，不是 skipped。
- **部署到 beta**：執行 `gh workflow run deploy-beta.yml -f version="$VERSION"`，等 run 結束，再執行 `gh api "repos/saltchang/selah/deployments?environment=beta&ref=$TAG" --jq '.[0] | .id, .payload.digest'`。輸出一個 Deployment ID 與 `ghcr.io/saltchang/selah:$VERSION` 的 digest。為它建立 state 為 `success`、`description` 為該 digest 的 Deployment status 後，`gh run list --workflow deploy.yml --limit 1 --json displayTitle,conclusion` 顯示 `Deploy to beta`；beta environment 的 `BASE_URL` 能服務時 `conclusion` 是 `success`。`description` 是其他 digest 時，run 在「Check that the environment reports the digest of the deployed image」失敗。
- **Promote**：在「部署到 beta」成功後執行 `gh workflow run promote.yml -f version="$VERSION"`，等 run 結束。`ghcr.io/saltchang/selah:stable`、`:X.Y` 與 `:X` 的 `digest` 與 `:$VERSION` 相同；`gh release view "$TAG" --json isPrerelease --jq .isPrerelease` 輸出 `false`；`gh api repos/saltchang/selah/releases/latest --jq .tag_name` 輸出 `$TAG`；`deploy/verify-release.sh stable` 輸出三列 `verified`。以沒有 beta Deployment 的版本執行時，run 失敗並寫出 `no successful beta deployment of`，`stable` 的 digest 不變。
- **發版 script 的測試**：執行 `deploy/release-notes.test.sh`、`deploy/release-signed.test.sh` 與 `deploy/promote-check.test.sh`。輸出 `release-notes.sh: every test passed`、`release-signed.sh, verify-release.sh: every test passed` 與 `promote-check.sh: every test passed`。

## Gotchas

- `gh attestation verify` 需要登入 GitHub。沒有登入時，「驗證 image」在簽章之後失敗，看起來像 attestation 不存在。
- 發行版在 CI 的 `release` job 完成前是 draft。Draft 的發行版沒有附件，而且 `gh release view` 只對有寫入權限的帳號顯示它。
- Sigstore 的 Rekor 回 `500` 時，`release` job 失敗，發行版停在 draft，發行版的 scenario 失敗。處理見[發版](../architecture/operations.md#發版)。
- Repo 的 Actions 設定不允許 GitHub Actions 建立 PR 時，`release-please` job 失敗，沒有 release PR，「Release PR 的檢查」失敗。
- 本 repo 外的 beta 環境沒有部署，或 beta environment 沒有 `BASE_URL` secret 時，「部署到 beta」在 smoke 的步驟失敗，「Promote」因為沒有成功的 beta Deployment 而被拒絕。
- `deploy` workflow 依 Deployment 的 `sha` 讀取 workflow 檔。測試用的 Deployment 指向沒有本功能的 commit 時，run 的標題是 `Deploy`，beta 的 status 被略過。
