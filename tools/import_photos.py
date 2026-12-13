"""Re-syncs photos/ from a source folder, then rebuilds manifest.json.

    python tools/import_photos.py ["C:/path/to/source folder"] [--push]

For every file in the source folder:
  * works out when it was taken: a standalone year in the filename wins
    (e.g. "_CHECK-2023-...", "2022 holiday.jpg"), then the EXIF date, then
    the file's modified date;
  * copies it to photos/ as YYYY-MM-DD-originalname.ext, byte for byte
    (no resizing, no recompression);
  * HEIC/HEIF is converted to full-resolution JPEG (quality 95, no chroma
    subsampling) so it shows in every browser;
  * old video formats (3gp, avi, ...) are converted to mp4. mp4/mov are copied.

photos/ is emptied first, so the source folder is the single source of truth:
add, remove or swap files there and run this again.
Needs: pip install pillow pillow-heif   (and ffmpeg on PATH for video)
"""
import datetime as dt
import os
import re
import shutil
import subprocess
import sys

from PIL import Image
import pillow_heif

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_manifest  # noqa: E402

pillow_heif.register_heif_opener()

ROOT = build_manifest.ROOT
PHOTOS = os.path.join(ROOT, "photos")
DEFAULT_SOURCE = os.path.join(os.path.expanduser("~"), "OneDrive", "Desktop", "harry-2008-2026")

COPY_EXT = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".mp4", ".m4v", ".mov", ".webm"}
HEIC_EXT = {".heic", ".heif"}
CONVERT_VIDEO_EXT = {".3gp", ".3g2", ".avi", ".wmv", ".mpg", ".mpeg", ".mkv", ".flv"}


def exif_date(path):
    try:
        with Image.open(path) as im:
            ex = im.getexif()
            raw = ex.get_ifd(0x8769).get(36867) or ex.get(306)
        if raw:
            return dt.datetime.strptime(str(raw).strip()[:19], "%Y:%m:%d %H:%M:%S")
    except Exception:
        pass
    return None


def taken(path, name):
    date = exif_date(path) or dt.datetime.fromtimestamp(os.path.getmtime(path))
    year = build_manifest.year_of(os.path.splitext(name)[0])
    if year and year != date.year:
        date = date.replace(year=year, day=min(date.day, 28))
    return date


def slug(stem):
    s = re.sub(r"[^A-Za-z0-9]+", "-", stem).strip("-")
    return s or "photo"


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    push = "--push" in sys.argv
    source = args[0] if args else DEFAULT_SOURCE
    if not os.path.isdir(source):
        sys.exit(f"Source folder not found: {source}")

    os.makedirs(PHOTOS, exist_ok=True)
    for f in os.listdir(PHOTOS):
        os.remove(os.path.join(PHOTOS, f))

    for name in sorted(os.listdir(source)):
        src = os.path.join(source, name)
        stem, ext = os.path.splitext(name)
        ext = ext.lower()
        if not os.path.isfile(src) or ext not in COPY_EXT | HEIC_EXT | CONVERT_VIDEO_EXT:
            print(f"  skip  {name}")
            continue
        when = taken(src, name)
        base = f"{when:%Y-%m-%d}-{slug(stem)}"
        if ext in HEIC_EXT:
            dest = os.path.join(PHOTOS, base + ".jpg")
            with Image.open(src) as im:
                kw = {"quality": 95, "subsampling": 0}
                if im.info.get("exif"):
                    kw["exif"] = im.info["exif"]
                if im.info.get("icc_profile"):
                    kw["icc_profile"] = im.info["icc_profile"]
                im.convert("RGB").save(dest, "JPEG", **kw)
        elif ext in CONVERT_VIDEO_EXT:
            dest = os.path.join(PHOTOS, base + ".mp4")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src,
                            "-c:v", "libx264", "-crf", "14", "-preset", "slow", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", dest], check=True)
        else:
            dest = os.path.join(PHOTOS, base + ext)
            shutil.copy2(src, dest)
        print(f"  {when:%Y-%m-%d}  {name}  ->  photos/{os.path.basename(dest)}")

    build_manifest.build()

    if push:
        def git(*a):
            subprocess.run(["git", "-C", ROOT, *a], check=True)
        git("add", "-A")
        if subprocess.run(["git", "-C", ROOT, "diff", "--cached", "--quiet"]).returncode:
            git("commit", "-m", "Update photos")
            git("push")
        else:
            print("No changes to push.")


if __name__ == "__main__":
    main()
