#!/usr/bin/env bash
# Build the game and publish web/ to the gh-pages branch (served by GitHub Pages).
# Asset URLs get a content-hash version tag so browsers never mix old and new files.
set -euo pipefail
cd "$(dirname "$0")"
./build.sh
V=$(cat web/main.js web/grand_theft_simp.wasm | sha256sum | cut -c1-10)
TMP=$(mktemp -d)
trap 'git worktree remove --force "$TMP" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
git fetch -q origin gh-pages 2>/dev/null || true
if git rev-parse -q --verify origin/gh-pages >/dev/null; then
  git worktree add -q --detach "$TMP" origin/gh-pages
else
  git worktree add -q --detach "$TMP"
  git -C "$TMP" checkout -q --orphan gh-pages-new
  git -C "$TMP" rm -rqf . || true
fi
cp web/grand_theft_simp.wasm "$TMP/"
sed "s|src=\"main.js\"|src=\"main.js?v=$V\"|" web/index.html > "$TMP/index.html"
sed "s|'grand_theft_simp.wasm'|'grand_theft_simp.wasm?v=$V'|" web/main.js > "$TMP/main.js"
touch "$TMP/.nojekyll"
grep -q "main.js?v=$V" "$TMP/index.html" && grep -q "wasm?v=$V" "$TMP/main.js" || { echo "version stamping failed" >&2; exit 1; }
git -C "$TMP" add -A
if git -C "$TMP" diff --cached --quiet; then
  echo "Nothing changed; site is already up to date."
  exit 0
fi
git -C "$TMP" commit -qm "Publish build $V"
git -C "$TMP" push -q origin HEAD:refs/heads/gh-pages
echo "Published build $V. GitHub Pages usually updates within a minute or two."
