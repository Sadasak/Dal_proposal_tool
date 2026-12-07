#!/usr/bin/env python3
"""Make the hand-over zip: dist/dal-proposal-tool.zip.

    python3 tests/tools/make_zip.py

Everything goes under one folder, dal-proposal-tool/, in this order of importance: OPEN-TOOL.html and
README.md for the team, app/ (the tool), the steering files for AI agents, then brand/, design/ and
tests/ for maintainers.

Left out: .git, notes/ (internal build notes), dist/, tests/out/, tests/fixtures/generated/, caches and
.DS_Store files. Before the zip is kept, every text file in it is scanned for private strings: local
user paths, email addresses outside example.com, and real Jordanian phone numbers (the placeholders are
all zeros). Extra strings, one regular expression per line, can be listed in notes/private-strings.txt,
which never ships. If anything is found, the zip is deleted and the script exits with status 1, listing
each hit.
"""
import os
import re
import sys
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
FOLDER = "dal-proposal-tool"
OUT = os.path.join(ROOT, "dist", FOLDER + ".zip")

INCLUDE = ["OPEN-TOOL.html", "README.md", "AGENTS.md", ".gitignore", ".kiro/steering", "app", "brand", "design", "tests"]
SKIP_DIRS = {".git", "notes", "dist", "__pycache__", "node_modules"}
SKIP_PATHS = {"tests/out", "tests/fixtures/generated"}
SKIP_FILES = {".DS_Store", "Thumbs.db"}
TEXT_EXT = {".md", ".html", ".js", ".css", ".json", ".py", ".sh", ".txt", ".svg", ".tsv", ".gitignore"}
STORED_EXT = {".png", ".jpg", ".jpeg", ".pdf", ".zip"}

# What must never ship. Placeholders such as name@example.com and +962 7 0000 0000 are fine.
CHECKS = [
    ("local user path", re.compile(r"/Users/[A-Za-z]|/home/(?!web_user)[a-z]|[A-Za-z]:\\\\Users\\\\")),
    # A real number has a digit other than 0 after the mobile prefix; the placeholders are all zeros.
    ("phone number", re.compile(r"\+962[\s-]*7[\s-]*[1-9]|\b07[789][\s-]?[1-9]\d{2}[\s-]?\d{4}\b")),
    # Bounded and anchored at the start of a word, so long base64 runs cannot make the search slow.
    # The last label must be letters, so a package@1.2.3 reference is not taken for an address.
    ("email address", re.compile(r"(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){0,4}\.[A-Za-z]{2,24}\b")),
]
# Embedded photos and logos are skipped before the scan: they are data, not text.
DATA_URL = re.compile(r"data:[\w/+.-]{1,40};base64,[A-Za-z0-9+/=]+")
ALLOWED_EMAIL_DOMAINS = ("example.com", "example.org", "example.net")
EXTRA_STRINGS = os.path.join(ROOT, "notes", "private-strings.txt")
NOT_SCANNED = {"tests/tools/make_zip.py"}


def private_checks():
    checks = list(CHECKS)
    if os.path.exists(EXTRA_STRINGS):
        with open(EXTRA_STRINGS, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#"):
                    checks.append(("listed in notes/private-strings.txt", re.compile(line)))
    return checks


def files_to_ship():
    for item in INCLUDE:
        path = os.path.join(ROOT, item)
        if os.path.isfile(path):
            yield item
            continue
        if not os.path.isdir(path):
            raise SystemExit("missing: " + item)
        for folder, dirs, names in os.walk(path):
            rel_folder = os.path.relpath(folder, ROOT).replace(os.sep, "/")
            dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and (rel_folder + "/" + d) not in SKIP_PATHS)
            for name in sorted(names):
                if name in SKIP_FILES or name.endswith(".pyc"):
                    continue
                yield rel_folder + "/" + name


def scan(zip_path):
    checks = private_checks()
    hits = []
    with zipfile.ZipFile(zip_path) as archive:
        for info in archive.infolist():
            rel = info.filename.split("/", 1)[1]
            ext = os.path.splitext(info.filename)[1].lower() or os.path.basename(info.filename)
            if ext not in TEXT_EXT or rel in NOT_SCANNED:
                continue
            text = DATA_URL.sub("data:", archive.read(info).decode("utf-8", "ignore"))
            for kind, pattern in checks:
                for match in pattern.finditer(text):
                    found = match.group(0)
                    if kind == "email address" and found.lower().endswith(ALLOWED_EMAIL_DOMAINS):
                        continue
                    line = text.count("\n", 0, match.start()) + 1
                    hits.append(f"{rel}:{line}: {kind}: {found!r}")
    return hits


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    if os.path.exists(OUT):
        os.remove(OUT)
    count, size = 0, 0
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for rel in files_to_ship():
            full = os.path.join(ROOT, rel)
            method = zipfile.ZIP_STORED if os.path.splitext(rel)[1].lower() in STORED_EXT else zipfile.ZIP_DEFLATED
            archive.write(full, FOLDER + "/" + rel, compress_type=method)
            count += 1
            size += os.path.getsize(full)
    hits = scan(OUT)
    if hits:
        os.remove(OUT)
        print("Private strings found, zip not written:")
        print("\n".join("  " + hit for hit in hits))
        sys.exit(1)
    print(f"{OUT}")
    print(f"{count} files, {size / 1e6:.1f} MB unpacked, {os.path.getsize(OUT) / 1e6:.1f} MB zipped, private-string scan clean")


if __name__ == "__main__":
    main()
