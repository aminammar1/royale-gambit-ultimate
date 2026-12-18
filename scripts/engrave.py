"""Engrave the champion bots' portraits (M10): ink lines whose width follows the photo's tone,
faded to paper in an oval, as a newspaper engraving. One PNG per champion, ink on transparent;
the app lays it on paper (at night on a shaded paper plate, never inverted into a negative).

The photos and their crops are halftone.py's (assets/wc-pictures/champions.json); FIX tightens
the crops that miss the face at this size. Each portrait carries its photo's credit (CREDITS.md).

    uv run --with pillow --with numpy python scripts/engrave.py
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "wc-pictures"
OUT = ROOT / "apps" / "desktop" / "src" / "assets" / "bots"
SIZE, SS = 360, 3  # output side, supersampling
SPACING = 3.2 * SS  # line pitch, in supersampled pixels
INK = (0x1B, 0x1A, 0x17)

PHOTOS = {
    "tal": "php94EiHq.jpeg", "fischer": "phpyqe4zE.jpeg", "karpov": "phpdWrLWO.jpeg",
    "kasparov": "kasparov-23.jpg", "kramnik": "kramnik-candidates-2018.jpg", "anand": "phpFMy4uQ.jpeg",
    "carlsen": "phpDDuqK0.jpeg", "ding": "phpopdjZ4.jpg", "gukesh": "phpaL0xY6.jpg",
    "sindarov": "sindarov-olympiad-2026.jpg",
}
SPECS = json.loads((SRC / "champions.json").read_text())
# Crops tighter on the face than the nav's, where the nav's miss it.
FIX = {"ding": ((0.47, 0.47), 0.42), "anand": ((0.5, 0.37), 0.62)}


def crop(photo, focus, size):
    side = min(photo.width, photo.height) * size
    cx, cy = focus[0] * photo.width, focus[1] * photo.height
    left = min(max(cx - side / 2, 0), photo.width - side)
    top = min(max(cy - side / 2, 0), photo.height - side)
    return photo.crop((round(left), round(top), round(left + side), round(top + side)))


def engrave(photo, focus, size):
    n = SIZE * SS
    g = crop(ImageOps.exif_transpose(photo).convert("L"), focus, size).resize((n, n), Image.Resampling.LANCZOS)
    g = Image.blend(ImageOps.autocontrast(g, cutoff=2), ImageOps.equalize(g), 0.35).filter(ImageFilter.GaussianBlur(SS * 0.8))
    a = np.asarray(g, dtype=np.float32) / 255.0
    yy, xx = np.mgrid[0:n, 0:n] / n
    # Oval vignette: the face stays, the background fades to paper.
    r = np.sqrt(((xx - 0.5) / 0.44) ** 2 + ((yy - 0.47) / 0.52) ** 2)
    fade = np.clip((r - 0.62) / 0.38, 0, 1) ** 1.5
    a = a * (1 - fade) + fade
    dark = np.clip(1 - a, 0, 1) ** 1.15
    # Lines: each row of pixels belongs to its nearest line; it is ink if it lies within half the
    # line's width, the width set by the tone sampled on the line's centre.
    y = np.arange(n, dtype=np.float32)[:, None]
    k = np.round(y / SPACING)
    centre = k * SPACING
    rows = np.clip(centre, 0, n - 1).astype(int)
    tone = dark[rows[:, 0], :]
    half = tone * SPACING * 0.5
    ink = (np.abs(y - centre) < half).astype(np.float32)
    alpha = Image.fromarray((ink * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (SIZE, SIZE), INK + (0,))
    out.putalpha(alpha)
    return out


OUT.mkdir(parents=True, exist_ok=True)
for name, file in PHOTOS.items():
    spec = SPECS[file] or {}
    focus, size = FIX.get(name, (spec.get("focus", (0.5, 0.4)), spec.get("size", 0.8)))
    engrave(Image.open(SRC / file), focus, size).save(OUT / f"{name}.png", optimize=True)
    print(name)
