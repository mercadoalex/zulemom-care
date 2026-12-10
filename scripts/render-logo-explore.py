#!/usr/bin/env python3
"""Renders PNGs (rsvg-convert) and the contact sheet for brand/explore/. Needs rsvg-convert + Pillow."""
import subprocess, pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent / "brand" / "explore"
PNG = ROOT / "png"
CREAM, BLACK = (255, 248, 238), (0, 0, 0)
FONT = "/System/Library/Fonts/Helvetica.ttc"


def render(svg, out, width, bg):
    subprocess.check_call(["rsvg-convert", "-w", str(width), "-b", bg, str(svg), "-o", str(out)])


def main():
    PNG.mkdir(exist_ok=True)
    for svg in sorted(ROOT.glob("*.svg")):
        dark = svg.stem.endswith("-dark")
        bg = "#000000" if dark else "#FFF8EE"
        if svg.stem.startswith("lockup"):
            render(svg, PNG / f"{svg.stem}-1024.png", 1024, bg)
        else:
            for s in (48, 192, 1024):
                render(svg, PNG / f"{svg.stem}-{s}.png", s, bg)

    lab = ImageFont.truetype(FONT, 30)
    small = ImageFont.truetype(FONT, 22)
    W = 2400
    # rows: (title, [(label, file, width)], dark)
    def tile(f, w):
        im = Image.open(PNG / f)
        return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)

    sections = []
    for dark in (False, True):
        sfx = "-dark" if dark else ""
        sections.append((dark, [
            [(f"1A Abrazo con corazon + MX cursive{' (dark)' if dark else ''}", f"lockup-1A{sfx}-1024.png", 1000),
             (f"1B Abrazo con corazon + handwriting placeholder", f"lockup-1B{sfx}-1024.png", 1000)],
            [(f"2A Abrazo sencillo + MX cursive", f"lockup-2A{sfx}-1024.png", 1100),
             (f"2B Abrazo sencillo + handwriting placeholder", f"lockup-2B{sfx}-1024.png", 1100)],
        ], [(f"mark {k}", f"mark-{k}{sfx}-192.png", 192) for k in ("1", "1z", "2", "2z")],
           [(f"{k} @48", f"mark-{k}{sfx}-48.png", 48) for k in ("1", "1z", "2", "2z")]))

    sheets = []
    for dark, rows, marks, tiny in sections:
        bg = BLACK if dark else CREAM
        fg = (255, 248, 238) if dark else (31, 42, 68)
        im = Image.new("RGB", (W, 3000), bg)
        d = ImageDraw.Draw(im)
        y = 30
        d.text((40, y), "ZULEMOM CARE - logo exploration - " + ("on black (tablet mode)" if dark else "on cream"), fill=fg, font=lab)
        y += 70
        for row in rows:
            x, rh = 40, 0
            for label, f, w in row:
                t = tile(f, w)
                d.text((x, y), label, fill=fg, font=small)
                im.paste(t, (x, y + 34))
                x += w + 60
                rh = max(rh, t.height)
            y += rh + 80
        x = 40
        d.text((x, y), "Small marks: 192px, then the same at 48px (arms + heart / arms + cursive z)", fill=fg, font=small)
        y += 40
        for label, f, w in marks:
            im.paste(tile(f, w), (x, y)); d.text((x, y + w + 6), label, fill=fg, font=small); x += w + 50
        x += 60
        for label, f, w in tiny:
            im.paste(tile(f, w), (x, y + 70)); d.text((x - 10, y + 70 + w + 8), label, fill=fg, font=small); x += w + 90
        y += 192 + 60
        sheets.append(im.crop((0, 0, W, y)))
    out = Image.new("RGB", (W, sum(s.height for s in sheets)), CREAM)
    yy = 0
    for s in sheets:
        out.paste(s, (0, yy)); yy += s.height
    out.save(ROOT / "contact-sheet.png")
    print(out.size)


if __name__ == "__main__":
    main()
