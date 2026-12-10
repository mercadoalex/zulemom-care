# Logo exploration: "El abrazo" (not wired into the app)

Layouts: 1 = Abrazo con corazón, 2 = Abrazo sencillo. Lettering: A = school cursive, B = handwriting placeholder.
- `lockup-{1A,1B,2A,2B}[-dark].svg`, `mark-{1,1z,2,2z}[-dark].svg` (text is outlined, no font needed). `png/` has 1024px lockups and 48/192/1024px marks. `contact-sheet.png` shows all.
- Regenerate: `python3 scripts/build-logo-explore.py && python3 scripts/render-logo-explore.py` (needs fonttools, hb-shape, rsvg-convert, Pillow).

## Fonts (`fonts/`)
- Lettering A: **Playwrite MX** (Google Fonts, TypeTogether), SIL OFL 1.1 (`fonts/OFL.txt`). Outlined in the SVGs.
- "Care"/"CARE": **Figtree**, SIL OFL 1.1 (Figtree Project Authors).
- Lettering B placeholder: **Homemade Apple**, Apache 2.0 (`fonts/HomemadeApple-LICENSE.txt`). To be replaced by the real handwriting.
OFL allows embedding outlined text in a logo; the font itself must not be sold on its own.
