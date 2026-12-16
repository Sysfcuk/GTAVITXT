#!/usr/bin/env bash
# Build the simulation core to WebAssembly and copy it next to index.html.
set -euo pipefail
cd "$(dirname "$0")"
rustup target add wasm32-unknown-unknown >/dev/null 2>&1 || true
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/neon_overdrive.wasm web/
echo "Built neon/web/neon_overdrive.wasm -- serve it with: python3 -m http.server -d neon/web 8080"
