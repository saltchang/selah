#!/usr/bin/env bash
# Verifies that the image of a selah release comes from this repo's CI: its cosign signature, and its SBOM and build
# provenance attestations. docs/self-hosting/README.md tells operators to run it before each upgrade.
# Needs cosign, and gh logged in to GitHub. Usage: deploy/verify-release.sh <version, such as 0.2.0>
set -euo pipefail

repo=saltchang/selah
image=ghcr.io/$repo:$1
workflow=$repo/.github/workflows/ci.yml
cosign verify --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity "https://github.com/$workflow@refs/heads/main" "$image" >/dev/null
echo "signature: verified"
for type in https://slsa.dev/provenance/v1 https://cyclonedx.org/bom; do
  gh attestation verify "oci://$image" --repo "$repo" --signer-workflow "$workflow" --predicate-type "$type" >/dev/null
  echo "$type: verified"
done
