#!/usr/bin/env python3
"""Makes the synthetic photos for the import tests (no people, only coloured blocks).

Usage: make_test_images.py <output folder>

  big-200mp.jpg     12240 x 16320 px, EXIF orientation 6 and a fake GPS position
  phone-12mp.jpg    3024 x 4032 px, same EXIF
  phone-12mp.heic   the 12 MP photo converted by macOS `sips` (skipped where sips is missing)

Stored pixels: red top-left, green top-right, blue bottom-left, yellow bottom-right.
EXIF orientation 6 means "turn 90 degrees clockwise to show", so a correct import is a landscape
picture with blue top-left, red top-right, yellow bottom-left and green bottom-right.
Existing files are kept. Needs Pillow.
"""
import os
import shutil
import subprocess
import sys

from PIL import Image

RED, GREEN, BLUE, YELLOW = (200, 30, 30), (20, 150, 60), (30, 60, 200), (235, 200, 40)
ORIENTATION_TAG, GPS_IFD = 0x0112, 0x8825
ROTATE_90_CW = 6


def make_photo(path, width, height):
    if os.path.exists(path):
        return
    image = Image.new("RGB", (width, height), RED)
    image.paste(GREEN, (width // 2, 0, width, height // 2))
    image.paste(BLUE, (0, height // 2, width // 2, height))
    image.paste(YELLOW, (width // 2, height // 2, width, height))
    stripe = max(8, width // 60)
    for index in range(0, 12):
        left = index * width // 12
        image.paste((250, 250, 245), (left, height // 2 - stripe // 2, left + width // 24, height // 2 + stripe // 2))
    exif = Image.Exif()
    exif[ORIENTATION_TAG] = ROTATE_90_CW
    exif[0x010F] = "Dal test camera"
    gps = exif.get_ifd(GPS_IFD)
    gps[1], gps[2] = "N", (10.0, 20.0, 30.0)
    gps[3], gps[4] = "E", (40.0, 50.0, 6.0)
    image.save(path, "JPEG", quality=85, exif=exif)


def describe(path):
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(path) as image:
        exif = image.getexif()
        gps = exif.get_ifd(GPS_IFD)
        print(f"{os.path.basename(path)}: {image.width} x {image.height}, {os.path.getsize(path) / 1e6:.1f} MB, "
              f"orientation {exif.get(ORIENTATION_TAG)}, GPS tags {len(gps)}")


def main(argv):
    if len(argv) != 2:
        print(__doc__)
        return 2
    folder = argv[1]
    os.makedirs(folder, exist_ok=True)
    big = os.path.join(folder, "big-200mp.jpg")
    phone = os.path.join(folder, "phone-12mp.jpg")
    heic = os.path.join(folder, "phone-12mp.heic")
    make_photo(big, 12240, 16320)
    make_photo(phone, 3024, 4032)
    describe(big)
    describe(phone)
    if os.path.exists(heic):
        print(f"{os.path.basename(heic)}: {os.path.getsize(heic) / 1e6:.2f} MB")
    elif shutil.which("sips"):
        done = subprocess.run(["sips", "-s", "format", "heic", phone, "--out", heic], capture_output=True, text=True)
        ok = done.returncode == 0 and os.path.exists(heic)
        print(f"{os.path.basename(heic)}: " + (f"{os.path.getsize(heic) / 1e6:.2f} MB" if ok else "sips failed: " + done.stderr.strip()))
    else:
        print("phone-12mp.heic: skipped, sips was not found")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
