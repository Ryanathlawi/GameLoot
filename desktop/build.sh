#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../wxt-dev-wxt"
FGC_DESKTOP=1 npx wxt build
rm -rf "$HERE/extension"
cp -r dist/chrome-mv3 "$HERE/extension"
node -e 'const k=require(process.argv[1]); require("fs").writeFileSync(process.argv[2], JSON.stringify({id:k.id}))' "$HERE/extension-key.json" "$HERE/extension/desktop-id.json"
npx wxt build
cd "$HERE"
npm install --omit=dev --no-audit --no-fund
echo "done: $HERE/extension"
