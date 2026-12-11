#!/usr/bin/env bash
# Tells the release job what an earlier attempt of it already did, so that a rerun after a Sigstore failure signs the
# image and attests its SBOM only once. Prints signed=<true|false> and sbom=<true|false>. When the SBOM attestation
# exists, writes its SBOM to the file, so the release attaches the SBOM that was attested.
# A failed check prints false, and the job signs or attests again. cosign verify also lists the build provenance as a
# signature, so only a result of the cosign signature type counts. Needs cosign, and gh logged in to GitHub.
# Usage: deploy/release-signed.sh <image@digest> <SBOM file>
set -euo pipefail

repo=saltchang/selah
workflow=$repo/.github/workflows/ci.yml
if cosign verify --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity "https://github.com/$workflow@refs/heads/main" "$1" |
  grep --fixed-strings '"type":"https://sigstore.dev/cosign/sign/v1"' >/dev/null; then
  echo signed=true
else
  echo signed=false
fi
if gh attestation verify "oci://$1" --repo "$repo" --signer-workflow "$workflow" --predicate-type https://cyclonedx.org/bom \
  --format json --jq '.[0].verificationResult.statement.predicate' >"$2"; then
  echo sbom=true
else
  rm -f "$2"
  echo sbom=false
fi
