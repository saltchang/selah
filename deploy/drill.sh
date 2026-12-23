#!/usr/bin/env bash
# The drill of docs/self-hosting/README.md: installs the stable release with the reference deployment as an operator
# does, adds a music work with a score file, upgrades to the image of this commit, then backs up and restores. A restore
# from a backup that lacks one score file must fail. CI runs it in the image-check job after the other scenarios of the
# reference deployment.
# Environment: SELAH_IMAGE, the image of this commit; GH_TOKEN and GITHUB_REPOSITORY, to download the release.
# Usage: deploy/drill.sh <work directory>
set -euo pipefail

: "${SELAH_IMAGE:?set SELAH_IMAGE to the image of this commit}"
deploy=$(realpath "$(dirname "$0")")
work=$(realpath --canonicalize-missing "$1")
pdf=$(realpath "$deploy/../frontend/apps/web/e2e/scores/jbig2-jpx.pdf")
url=http://127.0.0.1:8080
email=drill@selah.test
password="correct horse battery staple"
mkdir -p "$work"
cd "$work"

api() { curl --silent --show-error --fail-with-body "$@"; }
step() { printf '\n== %s\n' "$1"; }
sign_in() {
  api --dump-header - --output /dev/null --header 'Content-Type: application/json' \
    --data "{\"email\":\"$email\",\"password\":\"$password\"}" "$url/api/v1/session" |
    sed -n 's/^set-cookie: \(__Host-selah_session=[^;]*\).*/\1/Ip'
}
# Prints the ID of the work's score file after checking that its content is the uploaded PDF.
check_library() {
  local cookie score_file
  cookie=$(sign_in)
  [ -n "$cookie" ] || { echo "the administrator cannot sign in"; return 1; }
  echo "the administrator signed in"
  score_file=$(api --cookie "$cookie" "$url/api/v1/music-works/$work_id/versions" | jq --raw-output '.items[0].score_files[0].id')
  api --cookie "$cookie" "$url/api/v1/score-files/$score_file/content" | cmp - "$pdf"
  echo "music work $work_id and its score file $score_file are readable"
}
# Adds the TOTP key to the old .env when it has none, then copies the .env to this commit's deployment.
configure_upgrade() {
  grep --quiet '^SELAH_TOTP_KEY=.' "$release/.env" ||
    printf '\nSELAH_TOTP_KEY=%s\n' "$(docker run --rm "$SELAH_IMAGE" generate-key)" >>"$release/.env"
  cp "$release/.env" "$deploy/.env"
}

step "Install the stable release as docs/self-hosting/README.md#安裝 says"
# The stable release is the newest one without the Pre-release mark; a pre-release is on the beta channel. The release
# job uploads the reference deployment some time after release-please creates the release, so a release without it is
# skipped.
# shortcut: until the promote workflow makes the first release stable, the drill starts from the newest pre-release.
# Delete the fallback once a stable release exists.
tag=$(gh api "repos/$GITHUB_REPOSITORY/releases?per_page=100" --jq '[.[] | select((.draft | not)
  and any(.assets[]; .name | test("^selah-deploy-.*\\.tar\\.gz$")))] | sort_by((.prerelease | not), .created_at) | last | .tag_name')
[ -n "$tag" ] || { echo "no release has the reference deployment"; exit 1; }
gh release download "$tag" --repo "$GITHUB_REPOSITORY" --pattern 'selah-deploy-*.tar.gz' --dir "$work" --clobber
release=$(find "$work" -maxdepth 1 -name 'selah-deploy-*.tar.gz' -printf '%f\n' | sed 's/\.tar\.gz$//')
echo "$release"
tar --extract --gzip --file "$release.tar.gz"
cp "$release/.env.example" "$release/.env"
sed --in-place --expression '/^COMPOSE_PROFILES=/d' --expression "s|^SELAH_PUBLIC_URL=.*|SELAH_PUBLIC_URL=$url|" \
  --expression "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 32)/" \
  --expression "s/^SELAH_MIGRATOR_PASSWORD=.*/SELAH_MIGRATOR_PASSWORD=$(openssl rand -hex 32)/" \
  --expression "s/^SELAH_APP_PASSWORD=.*/SELAH_APP_PASSWORD=$(openssl rand -hex 32)/" \
  --expression "s/^SELAH_TOTP_KEY=.*/SELAH_TOTP_KEY=$(openssl rand -hex 32)/" "$release/.env"
# The release's compose.yaml pins its image unless SELAH_IMAGE is set.
old() { (cd "$work/$release" && env --unset SELAH_IMAGE docker compose "$@"); }
old up --detach --wait
link=$(old run --rm --no-deps -T selah create-admin --email "$email" | tail --lines=1)
api --header 'Content-Type: application/json' \
  --data "{\"token\":\"${link##*#token=}\",\"password\":\"$password\"}" "$url/api/v1/password-setup"
cookie=$(sign_in)
work_id=$(api --cookie "$cookie" --header 'Content-Type: application/json' --data '{"title":"升級演練"}' \
  "$url/api/v1/music-works" | jq --raw-output .id)
version_id=$(api --cookie "$cookie" "$url/api/v1/music-works/$work_id/versions" | jq --raw-output '.items[0].id')
api --cookie "$cookie" --upload-file "$pdf" --header 'Content-Type: application/pdf' \
  "$url/api/v1/versions/$version_id/score-files/staff" >/dev/null
check_library

step "Upgrade to this commit as docs/self-hosting/README.md#升級 says"
configure_upgrade
totp_key=$(grep '^SELAH_TOTP_KEY=.' "$deploy/.env")
"$deploy/backup.sh" "$work/backup"
docker compose --file "$deploy/compose.yaml" up --detach --wait
docker compose --file "$deploy/compose.yaml" ps --all --format '{{.Service}} {{.Image}} {{.State}} {{.ExitCode}}'
# The administrator has no MFA, so the session from before the upgrade can only set it up.
status=$(curl --silent --output /dev/null --write-out '%{http_code}' --cookie "$cookie" "$url/api/v1/music-works")
[ "$status" = 403 ] || { echo "the upgraded server answered $status to an administrator without MFA"; exit 1; }
echo "the administrator must set up MFA after the upgrade"
# The rest of the drill signs in with the password only.
echo SELAH_REQUIRE_MFA=false >>"$release/.env"
configure_upgrade
docker compose --file "$deploy/compose.yaml" up --detach --wait
check_library

step "Roll back with the image as docs/self-hosting/README.md#回退 says, then upgrade again"
# A migration that the previous release cannot run on fails this step. Such a PR replaces this step with the restore
# of the pre-upgrade backup that docs/self-hosting/README.md#回退 gives, and its release notes forbid rolling back with
# the image. Once a release with that migration is out, the drill starts from it, so the next PR puts this step back.
old up --detach --wait --no-deps selah
rolled_back=$(old ps --format '{{.Image}}' selah)
echo "selah runs $rolled_back"
[ "$rolled_back" != "$SELAH_IMAGE" ]
check_library
configure_upgrade
[ "$(grep '^SELAH_TOTP_KEY=.' "$deploy/.env")" = "$totp_key" ] || { echo "the second upgrade changed the TOTP key"; exit 1; }
docker compose --file "$deploy/compose.yaml" up --detach --wait

step "Back up, lose the volumes and restore as docs/self-hosting/README.md#還原 says"
"$deploy/backup.sh" "$work/backup"
docker compose --file "$deploy/compose.yaml" down --volumes
"$deploy/restore.sh" "$work/backup"
check_library

step "Back up again: a file that no kept dump names leaves the backup"
postgres_image=$(docker compose --file "$deploy/compose.yaml" config --images postgres)
docker run --rm --volume "$work/backup/score-files:/backup" "$postgres_image" touch /backup/deleted
"$deploy/backup.sh" "$work/backup"
if docker run --rm --volume "$work/backup/score-files:/backup" "$postgres_image" test -e /backup/deleted; then
  echo "the backup kept a file that no dump names"
  exit 1
fi
echo "the backup deleted the file that no dump names"

step "Restore a backup that lacks one score file"
# The copied files belong to selah's user in the container, so a container removes one.
removed=$(docker run --rm --volume "$work/backup/score-files:/backup" "$postgres_image" sh -c 'file=$(find /backup -type f | head -n 1) && rm "$file" && echo "${file#/backup/}"')
echo "removed $removed from the backup"
docker compose --file "$deploy/compose.yaml" down --volumes
if output=$("$deploy/restore.sh" "$work/backup" 2>&1); then
  echo "$output"
  echo "the restore succeeded without $removed"
  exit 1
fi
echo "$output"
grep --quiet "^missing .*$removed\$" <<<"$output"
echo "the restore failed and selah check-storage named the missing file"
