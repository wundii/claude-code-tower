#!/bin/sh
# Writes a stand-in to docker/bin for each browser of the host, so that a Tower in the dev
# container finds it and can open links in it. Runs on the host, before `make dev`. The names
# are those of the core (crates/tower-core/src/browser.rs).
set -eu

cd "$(dirname "$0")/../docker/bin"

for name in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge \
  microsoft-edge-stable brave-browser brave firefox; do
  rm -f "$name"
  if program="$(command -v "$name")"; then
    printf '#!/bin/sh\nexec "$(dirname "$0")/on-host" "%s" "$@"\n' "$program" > "$name"
    chmod +x "$name"
  fi
done
