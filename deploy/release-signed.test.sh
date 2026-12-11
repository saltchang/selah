#!/usr/bin/env bash
# Tests release-signed.sh, and the signature check of verify-release.sh, with stubs of cosign and gh.
# TYPES lists the types of the Sigstore bundles that cosign verify finds from the main CI, such as the cosign signature
# and the build provenance. SBOM, when set, is the SBOM that gh finds in an attestation of the main CI.
set -euo pipefail

dir="$(cd "$(dirname "$0")" && pwd)"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
workflow=saltchang/selah/.github/workflows/ci.yml
image=ghcr.io/saltchang/selah@sha256:abc
sign=https://sigstore.dev/cosign/sign/v1
provenance=https://slsa.dev/provenance/v1
cat >"$work/bin/cosign" <<STUB
#!/usr/bin/env bash
args="\$*"
[ -n "\$TYPES" ] && [ "\${args%% ghcr.io/*}" = "verify --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-identity https://github.com/$workflow@refs/heads/main" ] || exit 10
printf '{"critical":{"type":"%s"},"optional":{}}\n' \$TYPES | paste -sd, | sed 's/.*/[&]/'
STUB
cat >"$work/bin/gh" <<STUB
#!/usr/bin/env bash
[ -n "\$SBOM" ] && [ "\$*" = "attestation verify oci://$image --repo saltchang/selah --signer-workflow $workflow --predicate-type https://cyclonedx.org/bom --format json --jq .[0].verificationResult.statement.predicate" ] && echo "\$SBOM"
STUB
chmod +x "$work/bin/cosign" "$work/bin/gh"
export PATH="$work/bin:$PATH"

failures=0
# expect <TYPES> <SBOM> <expected output> <expected SBOM file, or "none">
expect() {
  local output file
  rm -f "$work/sbom.json"
  output=$(TYPES=$1 SBOM=$2 "$dir/release-signed.sh" "$image" "$work/sbom.json" 2>/dev/null | tr '\n' ' ') || true
  file=$(cat "$work/sbom.json" 2>/dev/null || echo none)
  if [ "$output" != "$3" ] || [ "$file" != "$4" ]; then
    printf 'FAIL types=%s sbom=%s: printed "%s" and wrote "%s", expected "%s" and "%s"\n' "$1" "$2" "$output" "$file" "$3" "$4"
    failures=$((failures + 1))
  fi
}

expect '' '' 'signed=false sbom=false ' none
expect "$provenance" '' 'signed=false sbom=false ' none
expect "$provenance $sign" '' 'signed=true sbom=false ' none
expect "$sign $sign" '{"bomFormat":"CycloneDX"}' 'signed=true sbom=true ' '{"bomFormat":"CycloneDX"}'

verified=$(TYPES=$provenance SBOM= "$dir/verify-release.sh" 0.2.0 2>/dev/null) || true
if grep --quiet 'signature: verified' <<<"$verified"; then
  echo "FAIL verify-release.sh accepts an image with only the build provenance"
  failures=$((failures + 1))
fi

[ "$failures" -eq 0 ] && echo "release-signed.sh, verify-release.sh: every test passed"
exit "$((failures > 0))"
