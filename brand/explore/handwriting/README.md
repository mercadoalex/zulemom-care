# Lettering B: mamá's real handwriting

Status: **pendiente de foto.** The B lockups currently use Homemade Apple (Apache 2.0) only as a visibly different stand-in, labelled "pendiente de foto".

## The photo
- Dark pen (black or dark blue) on plain white paper, no lines or grid.
- Write "zulemom" 3 to 5 times, in her normal school cursive, large (about 5 cm tall). Her signature also works.
- Straight-on, phone parallel to the table, no angle. Daylight near a window, no shadow of the phone or hand.
- Full resolution JPG/PNG. Keep the original in `brand/explore/handwriting/photo/`.

## Pipeline
1. Grayscale and flatten uneven light (divide by a blurred copy), normalise, trim, upscale to 2400px.
2. Threshold (default 55%, adjustable) to a pure black/white bitmap.
3. `potrace` traces the outline of the strokes into smooth Bezier curves; `--turdsize` removes specks, `--opttolerance` simplifies.
4. Pick the best of the repetitions, and fit the path into the layouts (same centring and target width as `fit_path()` in `scripts/build-logo-explore.py`).
5. Check at 48px/192px, and that a thin stroke stays legible on the black tablet version (thicken with a small stroke if not).

## Run
```
brew install imagemagick potrace      # potrace is NOT installed on this machine yet
scripts/vectorize-handwriting.sh photo.jpg brand/explore/handwriting/zulemom-trace.svg 55
```
Output is one SVG path. Try thresholds 45 to 65 if strokes break up or blob. The script was written but not run, because there is no photo and potrace is missing.
