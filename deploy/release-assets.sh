#!/usr/bin/env bash
# Packs the files of the reference deployment that a release attaches, with the image pinned to the release:
# docs/architecture/operations.md#發版
# Usage: deploy/release-assets.sh <version> <image reference> <output directory>
set -euo pipefail

version=$1 image=$2 out=$3
dir="$out/selah-deploy-$version"
mkdir -p "$dir/postgres"
cd "$(dirname "$0")"
cp compose.yaml .env.example Caddyfile verify-release.sh backup.sh restore.sh "$dir/"
cp postgres/init.sh "$dir/postgres/"
sed --in-place "s|ghcr.io/saltchang/selah:main|$image|" "$dir/compose.yaml"
grep --quiet --fixed-strings "\${SELAH_IMAGE:-$image}" "$dir/compose.yaml"
tar --create --gzip --file "$out/selah-deploy-$version.tar.gz" --directory "$out" "selah-deploy-$version"
