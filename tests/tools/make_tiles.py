#!/usr/bin/env python3
"""Make the page pattern tiles in app/assets/tiles/ from the brand kit tiles, at a chosen strength.

    python3 tests/tools/make_tiles.py [strength]

strength 1.0 is the brand kit tile as it is; 0.5 draws the calligraphy half as strong, by moving every
pixel halfway towards the page colour (Floral White on light pages, Deep Forest on dark pages).

The tiles stay opaque PNGs on purpose. CSS opacity or mask-image on the pattern would do the same on
screen, but Chrome's PDF output for them is not safe: with mask-image, Apple's PDF engine (iPhone,
Mac Preview) hid most of the cover photo, and with opacity, Chrome drew the tile at another size.
"""
import os
import sys

from PIL import Image

STRENGTH = 0.5  # how strong the pattern is; change it here or pass it on the command line

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SOURCE = os.path.join(ROOT, "brand", "patterns", "tiles")
TARGET = os.path.join(ROOT, "app", "assets", "tiles")
PAGE_COLOURS = {"tile-light.png": (255, 253, 242), "tile-dark.png": (0, 67, 45)}


def make(name, background, strength):
    tile = Image.open(os.path.join(SOURCE, name)).convert("RGB")
    flat = Image.new("RGB", tile.size, background)
    # blend(flat, tile, s) = flat + (tile - flat) * s
    Image.blend(flat, tile, strength).save(os.path.join(TARGET, name), optimize=True)
    return os.path.getsize(os.path.join(TARGET, name))


def main():
    strength = float(sys.argv[1]) if len(sys.argv) > 1 else STRENGTH
    if not 0 < strength <= 1:
        raise SystemExit("strength must be above 0 and at most 1")
    os.makedirs(TARGET, exist_ok=True)
    for name, background in PAGE_COLOURS.items():
        size = make(name, background, strength)
        print(f"{os.path.relpath(os.path.join(TARGET, name), ROOT)}: strength {strength}, {size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
