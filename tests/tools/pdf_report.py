#!/usr/bin/env python3
"""Checks the exported PDFs and writes one PNG per page.

Usage: pdf_report.py <out dir> <name>=<expected pages>[:<text>=<times>] [...]

<text>=<times> also checks how often a piece of text occurs in the PDF, for example
editor-export=8:67=1 (the attendance of 67 is there once and the «67» badge is not).

For each <out dir>/<name>.pdf it reports the page count, the size, whether the text can be
extracted (so it is selectable), whether the mailto: and Instagram links are in the file, and how
many JPEG photos it holds. With PyMuPDF installed it also writes <name>-pNN.png for every page.
Exit status 1 when a file is missing, has the wrong page count, is 8 MB or more, has no text or
lacks a link.

PyMuPDF (pip install pymupdf) gives the full report. Without it, pypdf gives everything but the
PNGs and the photo count; with neither, only sizes and page counts are checked.
"""
import os
import re
import sys

HARD_LIMIT_MB = 8.0
GOAL_MB = 4.0
PNG_DPI = 96
MIN_ARABIC_LETTERS = 200
ARABIC_LETTER = re.compile(r"[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]")


def inspect_with_pymupdf(path, png_prefix):
    import fitz

    doc = fitz.open(path)
    text, links, photos = "", [], set()
    for number, page in enumerate(doc, start=1):
        text += page.get_text()
        links += [link.get("uri", "") for link in page.get_links()]
        for image in page.get_images(full=True):
            if doc.extract_image(image[0]).get("ext") in ("jpeg", "jpg"):
                photos.add(image[0])
        page.get_pixmap(dpi=PNG_DPI).save(f"{png_prefix}-p{number:02d}.png")
    return {"pages": doc.page_count, "text": text, "links": links, "photos": len(photos), "pngs": doc.page_count}


def inspect_with_pypdf(path, png_prefix):
    from pypdf import PdfReader

    reader = PdfReader(path)
    text, links = "", []
    for page in reader.pages:
        text += page.extract_text() or ""
        for annotation in page.get("/Annots") or []:
            action = annotation.get_object().get("/A")
            if action and "/URI" in action:
                links.append(str(action["/URI"]))
    return {"pages": len(reader.pages), "text": text, "links": links, "photos": None, "pngs": 0}


def inspect_basic(path, png_prefix):
    with open(path, "rb") as handle:
        data = handle.read()
    return {"pages": len(re.findall(rb"/Type\s*/Page(?![a-zA-Z])", data)), "text": None, "links": None, "photos": None, "pngs": 0}


def inspect(path, png_prefix):
    for reader in (inspect_with_pymupdf, inspect_with_pypdf):
        try:
            return reader(path, png_prefix)
        except ImportError:
            continue
    return inspect_basic(path, png_prefix)


def yes_no(value):
    return "n/a" if value is None else ("yes" if value else "NO")


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    out_dir = argv[1]
    failures = 0
    print(f"{'export':<18}{'pages':>6}{'size MB':>9}{'text':>6}{'mailto':>8}{'instagram':>11}{'photos':>8}{'PNGs':>6}  result")
    for spec in argv[2:]:
        name, _, rules = spec.partition("=")
        expected, _, text_rule = rules.partition(":")
        needle, _, needle_count = text_rule.partition("=")
        path = os.path.join(out_dir, name + ".pdf")
        if not os.path.isfile(path):
            print(f"{name:<18}  missing: {path}")
            failures += 1
            continue
        size_mb = os.path.getsize(path) / (1024 * 1024)
        info = inspect(path, os.path.join(out_dir, name))
        text, links = info["text"], info["links"]
        selectable = None if text is None else len(ARABIC_LETTER.findall(text)) >= MIN_ARABIC_LETTERS
        mailto = None if links is None else any(link.startswith("mailto:") for link in links)
        instagram = None if links is None else any(link.startswith("https://www.instagram.com/") for link in links)
        problems = []
        if expected and info["pages"] != int(expected):
            problems.append(f"expected {expected} pages")
        if size_mb >= HARD_LIMIT_MB:
            problems.append(f"over the {HARD_LIMIT_MB:g} MB limit")
        if selectable is False:
            problems.append("text is not selectable")
        if mailto is False:
            problems.append("no mailto link")
        if instagram is False:
            problems.append("no Instagram link")
        if needle and text is not None and text.count(needle) != int(needle_count):
            problems.append(f"text '{needle}' found {text.count(needle)} times, expected {needle_count}")
        notes = [] if size_mb < GOAL_MB else [f"over the {GOAL_MB:g} MB goal"]
        result = "FAIL: " + ", ".join(problems) if problems else "OK" + (" (" + ", ".join(notes) + ")" if notes else "")
        photos = "n/a" if info["photos"] is None else str(info["photos"])
        print(f"{name:<18}{info['pages']:>6}{size_mb:>9.2f}{yes_no(selectable):>6}{yes_no(mailto):>8}{yes_no(instagram):>11}{photos:>8}{info['pngs']:>6}  {result}")
        failures += 1 if problems else 0
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
