#!/bin/bash
# Use the native architecture of the current Mac. No release credentials or upload steps.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != "Darwin" ]; then
  echo "Please run this build on a Mac." >&2
  exit 1
fi
if [ -d "$HOME/.cargo/bin" ]; then export PATH="$HOME/.cargo/bin:$PATH"; fi
for cmd in node npm cargo rustc xcode-select; do
  if ! command -v "$cmd" >/dev/null; then echo "Missing $cmd. See README.md." >&2; exit 1; fi
done
xcode-select -p >/dev/null
npm ci --no-audit --no-fund
npm test
cargo test --locked --release -p glosscase-core
cargo build --locked --release -p glosscase-core --bins
triple="$(rustc -vV | sed -n 's/^host: //p')"
test -n "$triple"
mkdir -p src-tauri/binaries
cp "target/release/glosscase-x" "src-tauri/binaries/glosscase-x-$triple"
npm run tauri -- build --bundles app --config '{"bundle":{"externalBin":["binaries/glosscase-x"]}}'
app="target/release/bundle/macos/GlossCase.app"
test -d "$app"
test -x "$app/Contents/MacOS/glosscase-x"
mkdir -p out
ditto -c -k --sequesterRsrc --keepParent "$app" "out/GlossCase-$(uname -m)-macOS.zip"
printf '\nMac app built at %s/%s\n' "$PWD" "$app"
