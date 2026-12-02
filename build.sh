#!/usr/bin/env bash
# Build the game to WebAssembly and copy it next to index.html.
set -euo pipefail
cd "$(dirname "$0")"
rustup target add wasm32-unknown-unknown >/dev/null 2>&1 || true
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/grand_theft_simp.wasm web/
echo "Built web/grand_theft_simp.wasm -- serve it with: python3 -m http.server -d web 8080"
