#!/usr/bin/env python3
"""Generates the logo exploration SVGs in brand/explore/ (outlined text, no font dependency).
Needs: fonttools, hb-shape (harfbuzz). Fonts live in brand/explore/fonts/.
Run: python3 scripts/build-logo-explore.py
"""
import json, subprocess, pathlib, math
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parent.parent / "brand" / "explore"
FONTS = ROOT / "fonts"

LIGHT = dict(ink="#1F2A44", coral="#E8684A", yellow="#F5C242", word="#1F2A44", arms="#E8684A",
             heart="#F5C242", heart_line="#1F2A44", care1="#1F2A44", care2="#E8684A")
DARK = dict(word="#FFF8EE", arms="#F5C242", heart="#E8684A", heart_line="#FFF8EE",
            care1="#FFF8EE", care2="#F5C242")


def outline(font_file, text, size, x, y, anchor="start", features=()):
    """Shape `text` and return (svg path d, width). Baseline at y; anchor start|middle."""
    path = str(FONTS / font_file)
    cmd = ["hb-shape", path, text, "--output-format=json"] + [f"--features={f}" for f in features]
    glyphs = json.loads(subprocess.check_output(cmd))
    tt = TTFont(path)
    gs = tt.getGlyphSet()
    s = size / tt["head"].unitsPerEm
    total = sum(g["ax"] for g in glyphs) * s
    if anchor == "middle":
        x -= total / 2
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}")
    cx = 0
    for g in glyphs:
        tp = TransformPen(pen, (s, 0, 0, -s, x + (cx + g["dx"]) * s, y - g["dy"] * s))
        gs[g["g"]].draw(tp)
        cx += g["ax"]
    return pen.getCommands(), total


def bbox_of(d):
    from fontTools.svgLib.path import parse_path
    from fontTools.pens.boundsPen import BoundsPen
    bp = BoundsPen(None)
    parse_path(d, bp)
    return bp.bounds


def fit_path(font, text, cx, cy, target_w=None, target_h=None):
    """Outline `text` scaled so its ink bbox hits the target width/height, centred on (cx, cy)."""
    d, _ = outline(font, text, 100, 0, 0, "start")
    x0, y0, x1, y1 = bbox_of(d)
    k = target_w / (x1 - x0) if target_w else target_h / (y1 - y0)
    d, _ = outline(font, text, 100 * k, 0, 0, "start")
    x0, y0, x1, y1 = bbox_of(d)
    d, _ = outline(font, text, 100 * k, cx - (x0 + x1) / 2, -(y0 + y1) / 2 + cy, "start")
    return d


def word_path(lettering, cx, cy, w=620):
    font = "PlaywriteMX.ttf" if lettering == "A" else "HomemadeApple.ttf"
    return fit_path(font, "zulemom", cx, cy, target_w=w), None


def heart(cx, cy, w, c, sw):
    h = w
    return (f'<path d="M{cx} {cy+h*0.42} C{cx-w*0.62} {cy+h*0.02} {cx-w*0.42} {cy-h*0.42} {cx} {cy-h*0.12} '
            f'C{cx+w*0.42} {cy-h*0.42} {cx+w*0.62} {cy+h*0.02} {cx} {cy+h*0.42}Z" fill="{c["heart"]}" '
            f'stroke="{c["heart_line"]}" stroke-width="{sw}" stroke-linejoin="round"/>')


def arms(cx, cy, rx, ry, t0, t1, c, sw, hands=True):
    """Two mirrored elliptical arms from angle t0 (from top) to t1 (from top), degrees."""
    def pt(t, side):
        a = math.radians(t)
        return cx + side * rx * math.sin(a), cy - ry * math.cos(a)
    out = []
    for side, sweep in ((-1, 0), (1, 1)):
        x0, y0 = pt(t0, side)
        x1, y1 = pt(t1, side)
        large = 1 if (t1 - t0) > 180 else 0
        out.append(f'<path d="M{x0:.1f} {y0:.1f} A{rx} {ry} 0 {large} {sweep} {x1:.1f} {y1:.1f}" fill="none" '
                   f'stroke="{c["arms"]}" stroke-width="{sw}" stroke-linecap="round"/>')
        if hands:  # soft "hand" at the open end
            out.append(f'<circle cx="{x0:.1f}" cy="{y0:.1f}" r="{sw*0.78:.1f}" fill="{c["arms"]}"/>')
    return "\n  ".join(out)


def care_text(txt, font, size, x, y, anchor, fill, spacing=0, weight=None):
    # letter-spaced outlined text: place each letter manually
    parts, cur = [], 0
    widths = []
    for ch in txt:
        d, w = outline(font, ch, size, 0, 0)
        widths.append(w)
    total = sum(widths) + spacing * (len(txt) - 1)
    start = x - total / 2 if anchor == "middle" else x
    for ch, w in zip(txt, widths):
        d, _ = outline(font, ch, size, start + cur, y)
        parts.append(d)
        cur += w + spacing
    return f'<path d="{" ".join(parts)}" fill="{fill}"/>', total


def svg(w, h, body, title, bg=None):
    r = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" '
            f'aria-label="{title}">\n  <title>{title}</title>\n  {r}\n  {body}\n</svg>\n')


def label_pendiente(cx, y, fill):
    d, _ = outline("Figtree.ttf", "pendiente de foto", 26, cx, y, "middle")
    return f'<path d="{d}" fill="{fill}" opacity="0.7"/>'


def layout1(L, c):
    W, H = 1200, 1040
    cx, cy = 600, 400
    d, _ = word_path(L, cx, cy + 10)
    body = [arms(cx, cy, 400, 285, 48, 180, c, 34),
            f'<path d="{d}" fill="{c["word"]}"/>',
            heart(cx, 700, 96, c, 9)]
    care, _ = care_text("CARE", "Figtree.ttf", 84, cx, 905, "middle", c["care1"], spacing=40)
    body.append(care)
    if L == "B":
        body.append(label_pendiente(cx, 1000, c["care1"]))
    return W, H, "\n  ".join(body)


def layout2(L, c):
    W, H = 1560, 760
    cx, cy = 480, 330
    d, _ = word_path(L, cx, cy + 10)
    body = [arms(cx, cy, 400, 285, 48, 150, c, 34),
            f'<path d="{d}" fill="{c["word"]}"/>']
    care, _ = care_text("Care", "Figtree.ttf", 190, 960, 440, "start", c["care2"])
    body.append(care)
    if L == "B":
        body.append(label_pendiente(cx, 720, c["word"]))
    return W, H, "\n  ".join(body)


def mark(layout, with_z, c):
    """512x512 small mark: heavy strokes so it survives 48px and 16px favicons."""
    cx, cy, rx, ry = 256, 230, 190, 170
    if layout == 1:
        body = [arms(cx, cy, rx, ry, 40, 180, c, 52), heart(cx, 408, 128, c, 14)]
    else:
        body = [arms(cx, cy, rx, ry, 40, 150, c, 52), heart(cx, 440, 100, c, 12)]
    if with_z:
        d = fit_path("PlaywriteMX.ttf", "z", cx, 215, target_h=170)
        # z glyph centred horizontally by advance; fill word colour
        body.insert(1, f'<path d="{d}" fill="{c["word"]}" stroke="{c["word"]}" stroke-width="8" stroke-linejoin="round"/>')
    return 512, 512, "\n  ".join(body)


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    for dark in (False, True):
        c = dict(LIGHT, **DARK) if dark else LIGHT
        sfx = "-dark" if dark else ""
        bg = "#000000" if dark else None
        for n, fn in ((1, layout1), (2, layout2)):
            for L in "AB":
                w, h, body = fn(L, c)
                name = f"lockup-{n}{L}{sfx}"
                (ROOT / f"{name}.svg").write_text(svg(w, h, body, f"Zulemom Care {n}{L}", bg))
            for z in (False, True):
                w, h, body = mark(n, z, c)
                name = f"mark-{n}{'z' if z else ''}{sfx}"
                (ROOT / f"{name}.svg").write_text(svg(w, h, body, f"Zulemom Care mark {n}{'z' if z else ''}", bg))


if __name__ == "__main__":
    main()
