#!/usr/bin/env bash
# Tests release-signed.sh with stubs of cosign and gh. SIGNED=true makes cosign find a signature of the main CI,
# and SBOM, when set, is the SBOM that gh finds in an attestation of the main CI.
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/release-signed.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
workflow=saltchang/selah/.github/workflows/ci.yml
image=ghcr.io/saltchang/selah@sha256:abc
cat >"$work/bin/cosign" <<STUB
#!/usr/bin/env bash
[ "\$SIGNED" = true ] && [ "\$*" = "verify --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-identity https://github.com/$workflow@refs/heads/main $image" ]
STUB
cat >"$work/bin/gh" <<STUB
#!/usr/bin/env bash
[ -n "\$SBOM" ] && [ "\$*" = "attestation verify oci://$image --repo saltchang/selah --signer-workflow $workflow --predicate-type https://cyclonedx.org/bom --format json --jq .[0].verificationResult.statement.predicate" ] && echo "\$SBOM"
STUB
chmod +x "$work/bin/cosign" "$work/bin/gh"
export PATH="$work/bin:$PATH"

failures=0
# expect <SIGNED> <SBOM> <expected output> <expected SBOM file, or "none">
expect() {
  local output file
  rm -f "$work/sbom.json"
  output=$(SIGNED=$1 SBOM=$2 "$script" "$image" "$work/sbom.json" 2>/dev/null | tr '\n' ' ') || true
  file=$(cat "$work/sbom.json" 2>/dev/null || echo none)
  if [ "$output" != "$3" ] || [ "$file" != "$4" ]; then
    printf 'FAIL signed=%s sbom=%s: printed "%s" and wrote "%s", expected "%s" and "%s"\n' "$1" "$2" "$output" "$file" "$3" "$4"
    failures=$((failures + 1))
  fi
}

expect false '' 'signed=false sbom=false ' none
expect true '' 'signed=true sbom=false ' none
expect true '{"bomFormat":"CycloneDX"}' 'signed=true sbom=true ' '{"bomFormat":"CycloneDX"}'

[ "$failures" -eq 0 ] && echo "release-signed.sh: every test passed"
exit "$((failures > 0))"
