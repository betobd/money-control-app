"""Draws the app icon set from the design tokens.

The mark is the budget ring the app draws on Home and Budgets, with the money
symbol set in JetBrains Mono Bold — the same face every amount in the app is
rendered in. Colors are the tokens from `src/constants/theme.ts`, so the icon
cannot drift from the product's palette: change a token, re-run this.

    python scripts/generate-app-icons.py

Why a script rather than a checked-in export: the three Android layers and the two
splash marks are the same drawing at different sizes and colors, and keeping them
in step by hand is exactly how an icon set rots. The PNGs are committed; this
regenerates them.

Sizes are not arbitrary:

* `icon.png` is opaque and full-bleed. iOS rounds the corners itself, so the file
  must not carry its own rounded rectangle — the previous icon did, and Android
  then masked that shape again and left a white halo around it.
* `adaptive-icon.png` is the Android foreground layer. Android reserves the outer
  part of the canvas for the launcher's mask and parallax, so the mark is drawn
  smaller, inside the circle of 61% diameter that is guaranteed to stay visible.
* `monochrome-icon.png` feeds Android 13 themed icons, which use the alpha channel
  only. The ring's inside stays transparent so the glyph reads as a hole.
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / "assets/images"
FONT_FILE = ROOT / "assets/fonts/JetBrainsMono_700Bold.ttf"

SIZE = 1024
SUPERSAMPLE = 4
S = SIZE * SUPERSAMPLE

# Tokens from src/constants/theme.ts.
NAVY = (11, 20, 36, 255)          # dark.navigationSurface — the icon background
BLUE_DARK = (36, 107, 253, 255)   # light.progressFill — the ring on navy
BLUE_LIGHT = (121, 169, 255, 255) # dark.primaryAction — the spent arc
TEXT_DARK = (228, 235, 250, 255)  # dark.primaryText — the symbol on navy
BLUE_ON_LIGHT = (19, 91, 199, 255)  # light.primaryAction
TEXT_ON_LIGHT = (19, 33, 58, 255)   # light.primaryText
WHITE = (255, 255, 255, 255)

# Diameter of the mark as a fraction of the canvas.
FULL_BLEED = 0.68
# Android masks the 108dp canvas down to a 72dp viewport and only guarantees the
# central 66dp. Drawing at 47% of the canvas puts the mark at about 70% of what the
# launcher shows — inside the guarantee, and with the breathing room a launcher
# grid needs.
ANDROID_SAFE = 0.47

RING_THICKNESS = 0.116  # of the canvas
SYMBOL_HEIGHT = 0.27    # of the canvas, at full bleed
# How much of the ring is drawn in the lighter tone, from twelve o'clock.
SPENT_SWEEP = 104


def _draw_mark(draw, scale, ring_color, spent_color, symbol_color):
    center = S / 2
    outer = S * scale / 2
    thickness = S * RING_THICKNESS * scale / FULL_BLEED
    mid = outer - thickness / 2

    def box(radius):
        return [center - radius, center - radius, center + radius, center + radius]

    # The full ring, drawn as two discs so the inner edge stays exact; PIL's arc
    # width rounds, and at this thickness the rounding is visible.
    draw.ellipse(box(outer), fill=ring_color)
    draw.ellipse(box(outer - thickness), fill=(0, 0, 0, 0))

    if spent_color is not None:
        start = -90
        end = start + SPENT_SWEEP
        # PIL strokes an arc *inward* from its box, so the box is the outer edge of
        # the ring, not its centerline — passing the centerline leaves the arc half
        # a thickness inside the ring and the round ends standing proud of it.
        draw.arc(box(outer), start, end, fill=spent_color, width=math.ceil(thickness))
        for angle in (start, end):
            radians = math.radians(angle)
            x = center + mid * math.cos(radians)
            y = center + mid * math.sin(radians)
            radius = thickness / 2
            draw.ellipse([x - radius, y - radius, x + radius, y + radius], fill=spent_color)

    font = ImageFont.truetype(str(FONT_FILE), int(S * SYMBOL_HEIGHT * scale / FULL_BLEED))
    bounds = draw.textbbox((0, 0), "$", font=font)
    width = bounds[2] - bounds[0]
    height = bounds[3] - bounds[1]
    draw.text(
        (center - width / 2 - bounds[0], center - height / 2 - bounds[1]),
        "$",
        font=font,
        fill=symbol_color,
    )


def render(name, *, background, scale, ring_color, spent_color, symbol_color):
    """Draws one layer at 4x and resamples down, which is where the edges come from."""
    mark = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    _draw_mark(ImageDraw.Draw(mark), scale, ring_color, spent_color, symbol_color)

    canvas = Image.new("RGBA", (S, S), background)
    canvas.alpha_composite(mark)
    canvas.resize((SIZE, SIZE), Image.LANCZOS).save(IMAGES / name)
    return name


written = [
    # iOS and the store listing: opaque, no corner rounding of its own.
    render(
        "icon.png",
        background=NAVY,
        scale=FULL_BLEED,
        ring_color=BLUE_DARK,
        spent_color=BLUE_LIGHT,
        symbol_color=TEXT_DARK,
    ),
    # Android foreground, over adaptiveIcon.backgroundColor.
    render(
        "adaptive-icon.png",
        background=(0, 0, 0, 0),
        scale=ANDROID_SAFE,
        ring_color=BLUE_DARK,
        spent_color=BLUE_LIGHT,
        symbol_color=TEXT_DARK,
    ),
    # Android 13 themed icons: the system keeps the alpha and picks its own color,
    # so the two ring tones have to collapse into one.
    render(
        "monochrome-icon.png",
        background=(0, 0, 0, 0),
        scale=ANDROID_SAFE,
        ring_color=WHITE,
        spent_color=None,
        symbol_color=WHITE,
    ),
    # The splash sits on the app background, which is near-white in light mode:
    # the pale symbol would vanish there, so each scheme gets its own mark.
    render(
        "splash-icon.png",
        background=(0, 0, 0, 0),
        scale=FULL_BLEED,
        ring_color=BLUE_ON_LIGHT,
        spent_color=None,
        symbol_color=TEXT_ON_LIGHT,
    ),
    render(
        "splash-icon-dark.png",
        background=(0, 0, 0, 0),
        scale=FULL_BLEED,
        ring_color=BLUE_DARK,
        spent_color=None,
        symbol_color=TEXT_DARK,
    ),
]

for name in written:
    print(f"wrote assets/images/{name}")
