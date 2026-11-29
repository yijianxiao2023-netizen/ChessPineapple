#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
mkdir -p dist
out="dist/chesspineapple-${version}.zip"
rm -f "$out"
zip -r -q "$out" manifest.json background.js panel.html panel.css panel.js \
  src content engine lib model pieces icons LICENSE PRIVACY.md
echo "Created $out ($(du -h "$out" | cut -f1))"
