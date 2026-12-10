#!/usr/bin/env python3
"""Generate decorative PPTX background assets from theme tokens (DEV_PLAN 4.2).

Outputs (committed to git; regeneration is manual, not part of CI):
  src/assets/bg-pitch.png      - violet->pink diagonal gradient (Pitch theme)
  src/assets/bg-technical.png  - dark navy + faint grid + violet/teal glows

Requires Pillow: pip install pillow
Text/content is never baked into these images; they are backgrounds only.
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter

W, H = 1600, 900
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "assets")
os.makedirs(OUT, exist_ok=True)


def pitch_gradient() -> Image.Image:
    # Stops from slides.css: #4c1d95 0% -> #7c3aed 42% -> #db2777 100%
    stops = [(0.0, (76, 29, 149)), (0.42, (124, 58, 237)), (1.0, (219, 39, 119))]
    img = Image.new("RGB", (W, H))
    px = img.load()
    steps = 96  # quantize for PNG compressibility (banding is invisible at slide size)
    cache = {}
    for y in range(H):
        for x in range(W):
            t = (x + y) / (W + H)
            tq = round(t * steps) / steps
            if tq not in cache:
                for i in range(len(stops) - 1):
                    t0, c0 = stops[i]
                    t1, c1 = stops[i + 1]
                    if t0 <= tq <= t1:
                        f = 0 if t1 == t0 else (tq - t0) / (t1 - t0)
                        cache[tq] = tuple(round(c0[j] + (c1[j] - c0[j]) * f) for j in range(3))
                        break
            px[x, y] = cache[tq]
    return img


def technical_bg() -> Image.Image:
    base = Image.new("RGB", (W, H), (11, 16, 32))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(glow)
    # Violet glow top-right, teal glow bottom-left (CSS radial gradients).
    for cx, cy, r, color, max_a in [
        (W * 0.98, -H * 0.18, 620, (139, 92, 246), 110),
        (-W * 0.08, H * 1.12, 520, (45, 212, 191), 64),
    ]:
        for i in range(24, 0, -1):
            rr = r * i / 24
            a = int(max_a * (1 - i / 24))
            d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=color + (a,))
    glow = glow.filter(ImageFilter.GaussianBlur(60))
    img = Image.alpha_composite(base.convert("RGBA"), glow).convert("RGB")

    # Faint grid: rgba(148,163,255,0.07) lines every 64px over #0b1020.
    d = ImageDraw.Draw(img)
    grid = tuple(round(c * 0.07 + 11 * 0.93) if j == 0 else round(c * 0.07 + b * 0.93)
                 for j, (c, b) in enumerate(zip((148, 163, 255), (11, 16, 32))))
    for x in range(0, W + 1, 64):
        d.line([(x, 0), (x, H)], fill=grid, width=1)
    for y in range(0, H + 1, 64):
        d.line([(0, y), (W, y)], fill=grid, width=1)
    return img


if __name__ == "__main__":
    pitch_gradient().save(os.path.join(OUT, "bg-pitch.png"), optimize=True)
    technical_bg().save(os.path.join(OUT, "bg-technical.png"), optimize=True)
    for name in ("bg-pitch.png", "bg-technical.png"):
        p = os.path.join(OUT, name)
        print(f"{p}: {os.path.getsize(p) // 1024} KiB")
