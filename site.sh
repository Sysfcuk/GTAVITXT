#!/usr/bin/env bash
# Build the game and stage the publishable site in dist/.
# Asset URLs get a content-hash version tag so browsers never mix old and new
# files (GitHub Pages lets browsers cache files for 10 minutes).
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
V=$(cat web/main.js web/cutscenes.js web/audio.js web/grand_theft_simp.wasm | sha256sum | cut -c1-10)
rm -rf dist && mkdir dist
cp web/grand_theft_simp.wasm web/cutscenes.js web/audio.js dist/
sed -e "s|src=\"main.js\"|src=\"main.js?v=$V\"|" -e "s|src=\"cutscenes.js\"|src=\"cutscenes.js?v=$V\"|" -e "s|src=\"audio.js\"|src=\"audio.js?v=$V\"|" web/index.html > dist/index.html
sed "s|'grand_theft_simp.wasm'|'grand_theft_simp.wasm?v=$V'|" web/main.js > dist/main.js
grep -q "main.js?v=$V" dist/index.html && grep -q "cutscenes.js?v=$V" dist/index.html && grep -q "audio.js?v=$V" dist/index.html && grep -q "wasm?v=$V" dist/main.js \
  || { echo "version stamping failed" >&2; exit 1; }
echo "Staged site build $V in dist/"
