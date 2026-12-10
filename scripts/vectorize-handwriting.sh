#!/usr/bin/env bash
# Usage: scripts/vectorize-handwriting.sh photo.jpg [out.svg] [threshold%]
# Turns a photo of dark pen on white paper into a single-colour SVG path (outline of the strokes).
# Needs: ImageMagick (magick) and potrace.  macOS: brew install imagemagick potrace
set -euo pipefail
IN="${1:?photo path required}"; OUT="${2:-brand/explore/handwriting/zulemom-trace.svg}"; TH="${3:-55}"
for t in magick potrace; do command -v "$t" >/dev/null || { echo "Missing $t. Install: brew install imagemagick potrace" >&2; exit 1; }; done
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
# 1) grayscale, flatten uneven light (divide by blurred copy), stretch contrast, trim, upscale, threshold
magick "$IN" -auto-orient -colorspace Gray \
  \( +clone -blur 0x40 \) -compose Divide_Src -composite \
  -normalize -fuzz 8% -trim +repage -resize 2400x -threshold "${TH}%" "$TMP/bw.pbm"
# 2) trace; --turdsize drops specks, --alphamax/--opttolerance smooth and simplify curves
potrace "$TMP/bw.pbm" -s --flat --turdsize 30 --alphamax 1.1 --opttolerance 0.6 -o "$OUT"
echo "Wrote $OUT (single path, fill black). Recolour with fill=#1F2A44 and fit it into the lockup like fit_path() in scripts/build-logo-explore.py."
