#!/usr/bin/env bash
# Liest CHANGELOG.md für den Release-Workflow (ADR 0015).
#
#   scripts/changelog.sh version         die neueste Version mit Nummer, z. B. 0.1.0
#   scripts/changelog.sh notes 0.1.0     der Text unter dieser Version
#
# Ein Abschnitt beginnt mit `## [1.2.3] - 2026-12-06` (Klammern und Datum dürfen fehlen).
# „Unreleased“ hat keine Nummer und zählt nicht.
set -euo pipefail

file="${CHANGELOG:-$(dirname "$0")/../CHANGELOG.md}"
number='(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.]+)?'

case "${1:-}" in
  version)
    version=$(sed -nE "s/^## \[?v?($number)\]?( .*)?$/\1/p" "$file" | head -n 1)
    if [ -z "$version" ]; then
      echo "In $file steht keine Version (erwartet: ## [1.2.3] - Datum)." >&2
      exit 1
    fi
    echo "$version"
    ;;
  notes)
    version="${2:?Aufruf: changelog.sh notes <version>}"
    notes=$(awk -v version="$version" '
      /^## / {
        heading = $2
        gsub(/[\[\]]/, "", heading)
        sub(/^v/, "", heading)
        inside = (heading == version)
        next
      }
      inside { print }
    ' "$file" | sed -e '/./,$!d' | tac | sed -e '/./,$!d' | tac)
    if [ -z "$notes" ]; then
      echo "Unter Version $version steht in $file kein Text." >&2
      exit 1
    fi
    echo "$notes"
    ;;
  *)
    echo "Aufruf: changelog.sh version | notes <version>" >&2
    exit 1
    ;;
esac
