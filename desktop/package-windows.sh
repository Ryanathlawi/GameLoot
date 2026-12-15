#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
VERSION="$(node -p "require('$HERE/package.json').version")"
WORK="$(mktemp -d)"
STAGE="$WORK/GameLoot"
mkdir -p "$STAGE/runtime" "$HERE/dist"

L="$HERE/windows/launcher"
x86_64-w64-mingw32-windres "$L/launcher.rc" -O coff -o "$WORK/launcher.res"
x86_64-w64-mingw32-gcc -O2 -s -municode -mwindows "$L/launcher.c" "$WORK/launcher.res" -o "$STAGE/GameLoot.exe"

BASE="https://nodejs.org/dist/latest-v22.x"
curl -fsSL "$BASE/SHASUMS256.txt" -o "$WORK/SHASUMS256.txt"
ZIP_NAME="$(grep -o 'node-v[0-9.]*-win-x64.zip' "$WORK/SHASUMS256.txt" | head -1)"
curl -fsSL "$BASE/$ZIP_NAME" -o "$WORK/$ZIP_NAME"
(cd "$WORK" && grep " $ZIP_NAME\$" SHASUMS256.txt | sha256sum -c -)
unzip -q -j "$WORK/$ZIP_NAME" "${ZIP_NAME%.zip}/node.exe" "${ZIP_NAME%.zip}/LICENSE" -d "$WORK/node"
mv "$WORK/node/node.exe" "$STAGE/runtime/gameloot-engine.exe"
mv "$WORK/node/LICENSE" "$STAGE/runtime/NODE-LICENSE.txt"

cp -r "$HERE/app" "$HERE/extension" "$STAGE/"
printf '{"repo": "%s"}\n' "${GAMELOOT_REPO:-Ryanathlawi/GameLoot}" > "$STAGE/app/update.json"
mkdir -p "$STAGE/node_modules"
cp -r "$HERE/node_modules/playwright-core" "$STAGE/node_modules/"
cp "$HERE/package.json" "$STAGE/"
cp "$HERE/windows/GameLoot-debug.cmd" "$HERE/windows/README-AR.txt" "$STAGE/"
cp "$HERE/../LICENSE" "$STAGE/LICENSE.txt"

rm -f "$HERE/dist/GameLoot-Setup.exe" "$HERE/dist/GameLoot-Windows.zip"
makensis -V2 -DVERSION="$VERSION" -DSTAGE="$STAGE" -DOUT="$HERE/dist/GameLoot-Setup.exe" "$HERE/windows/installer.nsi"

(cd "$WORK" && zip -qr -9 "$HERE/dist/GameLoot-Windows.zip" GameLoot)

SHA="$(sha256sum "$HERE/dist/GameLoot-Setup.exe" | cut -d' ' -f1)"
printf '{\n  "version": "%s",\n  "sha256": {"GameLoot-Setup.exe": "%s"}\n}\n' "$VERSION" "$SHA" > "$HERE/dist/latest.json"

echo "version $VERSION, node $ZIP_NAME, repo '${GAMELOOT_REPO:-Ryanathlawi/GameLoot}'"
ls -la "$HERE/dist"
rm -rf "$WORK"
