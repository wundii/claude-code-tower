#!/usr/bin/env bash
# Setzt die Version von Tower überall, wo sie steht (ADR 0014): Cargo.toml (von dort nehmen
# sie die App und das .deb), Cargo.lock und package.json.
#
# Aufruf: scripts/set-version.sh 1.2.3    (oder: make version V=1.2.3)
set -euo pipefail

version="${1:-}"
# SemVer: 1.2.3, mit Vorabversion auch 1.2.3-rc.1
if ! [[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.]+)?$ ]]; then
  echo "Keine gültige Version: '$version'. Erwartet wird z. B. 1.2.3 oder 1.2.3-rc.1." >&2
  exit 1
fi

cd "$(dirname "$0")/.."

# Die Version des Workspace: die erste Zeile `version = "…"` unter [workspace.package]
sed -i -E "/^\[workspace\.package\]/,/^\[/ s/^version = \".*\"/version = \"$version\"/" Cargo.toml
# Die beiden Crates des Workspace in Cargo.lock: die Zeile nach ihrem Namen
sed -i -E "/^name = \"tower-(app|core)\"$/{n;s/^version = \".*\"/version = \"$version\"/}" Cargo.lock
# package.json: nur die Version des Pakets selbst, die erste
sed -i -E "0,/^  \"version\": \".*\"/ s//  \"version\": \"$version\"/" package.json

for file in Cargo.toml Cargo.lock package.json; do
  if ! grep -q "\"$version\"" "$file"; then
    echo "Die Version steht nicht in $file: Die Datei hat eine unerwartete Form." >&2
    exit 1
  fi
done

echo "Version $version gesetzt in Cargo.toml, Cargo.lock und package.json."
