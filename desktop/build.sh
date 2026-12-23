#!/bin/sh
set -eu
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SRC="$DIR/StillwaterOverlay.swift"
OUT="$DIR/stillwater-overlay"

if swiftc -O -target arm64-apple-macosx13.0 -framework AppKit -framework QuartzCore -framework WebKit "$SRC" -o "$OUT.arm64" 2>/dev/null \
  && swiftc -O -target x86_64-apple-macosx13.0 -framework AppKit -framework QuartzCore -framework WebKit "$SRC" -o "$OUT.x86_64" 2>/dev/null; then
  lipo -create "$OUT.arm64" "$OUT.x86_64" -output "$OUT"
  rm -f "$OUT.arm64" "$OUT.x86_64"
  echo "Built universal binary: $OUT"
else
  rm -f "$OUT.arm64" "$OUT.x86_64"
  swiftc -O -framework AppKit -framework QuartzCore -framework WebKit "$SRC" -o "$OUT"
  echo "Built native binary: $OUT"
fi
