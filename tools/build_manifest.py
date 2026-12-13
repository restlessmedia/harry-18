"""Builds manifest.json from whatever is in photos/ and music/.

Standard library only, so it runs both locally and in the GitHub Action.

Slides are shown in filename order. A file whose name starts with a year
(e.g. 2015-08-17-beach.jpg, or just 2015 beach.jpg) gets that year as its
caption. Otherwise any standalone 4-digit year in the name is used; failing
that, the slide has no year caption.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".avif"}
VIDEO_EXT = {".mp4", ".m4v", ".mov", ".webm"}
AUDIO_EXT = {".mp3", ".m4a", ".aac", ".wav", ".ogg"}
YEAR_RE = re.compile(r"(?<!\d)((?:19|20)\d\d)(?!\d)")


def year_of(name):
    m = YEAR_RE.search(name)
    return int(m.group(1)) if m else None


def listing(folder, exts):
    path = os.path.join(ROOT, folder)
    if not os.path.isdir(path):
        return []
    files = [f for f in os.listdir(path)
             if not f.startswith(".") and os.path.splitext(f)[1].lower() in exts]
    return sorted(files, key=lambda f: f.lower())


def build():
    slides = []
    for f in listing("photos", IMAGE_EXT | VIDEO_EXT):
        ext = os.path.splitext(f)[1].lower()
        slides.append({
            "src": "photos/" + f,
            "type": "video" if ext in VIDEO_EXT else "image",
            "year": year_of(f),
        })
    music = ["music/" + f for f in listing("music", AUDIO_EXT)]
    manifest = {"slides": slides, "music": music}
    with open(os.path.join(ROOT, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"manifest.json: {len(slides)} slides, {len(music)} music track(s)")
    return manifest


if __name__ == "__main__":
    build()
    sys.exit(0)
