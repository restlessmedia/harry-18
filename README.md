# Harry · 2008 – 2026

Full-screen photo slideshow for Harry's 18th, made for an iPad. Static site on GitHub Pages; every push to `main` redeploys.

## On the iPad
1. Open the site in Safari, tap **Share → Add to Home Screen**, then open it from the home-screen icon. That gives you true full screen with no browser bars.
2. Tap **Tap to start**. The screen stays awake while it runs.
3. Swipe left or right to move between photos. Tap once to show small controls (back to start, previous, pause/play, next); they fade away on their own. It loops forever.
4. To change the time per photo, add `?t=10` to the address for 10 seconds (the default is 7).

## Changing photos
**From the PC (easiest):** add, remove or swap files in `C:\Users\phill\OneDrive\Desktop\harry-2008-2026`, then run:

```
python tools/import_photos.py --push
```

This rebuilds `photos/` from that folder and pushes the result. Each file's year comes from:
1. a standalone year in the filename, which always wins. For example, `2022 holiday.jpg` or `_CHECK-2023-xyz.heic`;
2. otherwise, the photo's EXIF "date taken";
3. otherwise, the file's modified date.

Slides are sorted by date. Originals are copied byte for byte with no resizing. HEIC files become full-resolution JPEGs (quality 95) and old `.3gp` videos become `.mp4`.

**Directly on github.com:** upload files into `photos/`, naming each one so it starts with its date, such as `2022-06-01-anything.jpg`. Slides play in filename order, and the leading year is the caption. To remove a slide, delete its file. The photo list rebuilds itself on every deploy.

**Music (optional):** put `.mp3` or `.m4a` files in `music/` and they play in a loop. Music pauses while a video plays.

## Editing text
The title and ending cards are at the top of `app.js` (`TITLE_CARD`, `END_CARD`).
