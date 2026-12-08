#!/usr/bin/env bash
# Prepares WebKit on a Debian or Ubuntu host that lacks its system libraries, where
# `npx playwright install-deps webkit` (apt-get install as root) is not an option.
# It unpacks the packages into .run/webkit-libs, without root, and writes .run/minibrowser.sh,
# which run.sh then uses to start WebKit. See README.md.
set -euo pipefail
cd "$(dirname "$0")"
npm ci --silent
# The host lacks the libraries, so skip the check that install and test make.
export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
npx playwright install webkit >/dev/null
LIBS="$PWD/.run/webkit-libs"
if [ ! -d "$LIBS/usr" ]; then
  mkdir -p "$LIBS/debs"
  # The dry run lists the missing packages and exits with 1.
  PACKAGES=$(npx playwright install-deps --dry-run webkit 2>&1 | awk '/^  [a-z0-9]/ {print $1}' || true)
  (cd "$LIBS/debs" && apt-get download $PACKAGES >/dev/null)
  for deb in "$LIBS"/debs/*.deb; do dpkg -x "$deb" "$LIBS"; done
fi
WEBKIT=$(npx playwright install --dry-run webkit | awk '/Install location/ {print $3; exit}')/minibrowser-wpe
cat >.run/minibrowser.sh <<WRAPPER
#!/bin/sh
export WEBKIT_EXEC_PATH="$WEBKIT/bin" WEBKIT_INJECTED_BUNDLE_PATH="$WEBKIT/lib" WEBKIT_INSPECTOR_RESOURCES_PATH="$WEBKIT/share" WEBKIT_FORCE_COMPLEX_TEXT=1
export LD_LIBRARY_PATH="$WEBKIT/lib:$WEBKIT/sys/lib:$LIBS/usr/lib/x86_64-linux-gnu:$LIBS/lib/x86_64-linux-gnu"
export __EGL_VENDOR_LIBRARY_DIRS="$LIBS/usr/share/glvnd/egl_vendor.d" LIBGL_DRIVERS_PATH="$LIBS/usr/lib/x86_64-linux-gnu/dri"
exec "$WEBKIT/bin/MiniBrowser" "\$@"
WRAPPER
chmod +x .run/minibrowser.sh
echo "ok: run.sh starts WebKit with .run/minibrowser.sh"
