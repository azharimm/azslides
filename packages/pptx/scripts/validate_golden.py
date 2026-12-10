#!/usr/bin/env python3
"""Golden validation for Phase 2: 5 templates x ID/EN sample decks.

For every generated file assert:
- opens in python-pptx, 8 slides, 16:9
- expected titles/code/nodes are real editable text shapes
- speaker notes present on all 8 slides
- images appear ONLY as slide background fill (pitch/technical: exactly
  one blip per slide; all other templates: zero blips) and never as a
  picture shape carrying slide content
- Lesson template shows manual numbering ("1." ...)
"""
import glob
import os
import sys

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

EXPECTED = {
    "id": ["Dasar Autentikasi Web", "Autentikasi vs otorisasi", "Browser", "Server",
           "hashPassword", "verifyPassword", "Sesi vs token", "Tanya jawab"],
    "en": ["Web Authentication Basics", "Authentication vs authorization", "Browser", "Server",
           "hashPassword", "verifyPassword", "Sessions vs tokens", "Questions?"],
}
BG_TEMPLATES = {"pitch", "technical"}
files = sorted(glob.glob("output/golden/*.pptx"))
if len(files) != 10:
    sys.exit(f"FAIL: expected 10 golden files, found {len(files)} (run: bun run golden)")

failures = []

def check(cond, msg):
    if not cond:
        failures.append(msg)
        print("FAIL", msg)

for path in files:
    name = os.path.basename(path)[:-5]  # e.g. id-minimal
    lang, template = name.split("-", 1)
    prs = Presentation(path)
    check(len(prs.slides._sldIdLst) == 8, f"{name}: 8 slides")
    check(abs(prs.slide_width - 12192000) < 2000 and prs.slide_height == 6858000, f"{name}: 16:9")
    check(os.path.getsize(path) < 1_000_000, f"{name}: under 1MB ({os.path.getsize(path)})")

    joined_parts = []
    for i, slide in enumerate(prs.slides, 1):
        texts = []
        pictures = 0
        for shape in slide.shapes:
            if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
                pictures += 1
            if shape.has_text_frame and shape.text_frame.text.strip():
                texts.append(shape.text_frame.text)
        joined_parts.append("\n".join(texts))
        check(pictures == 0, f"{name} slide {i}: no picture shapes (got {pictures})")
        # "<a:blipFill" also starts with "<a:blip": count actual blip refs only.
        blips = slide.element.xml.count("<a:blip r:embed")
        want = 1 if template in BG_TEMPLATES else 0
        check(blips == want, f"{name} slide {i}: bg image blips == {want} (got {blips})")
        notes = slide.notes_slide.notes_text_frame.text.strip() if slide.has_notes_slide else ""
        check(len(notes) > 0, f"{name} slide {i}: speaker notes present")

    joined = "\n".join(joined_parts)
    for needle in EXPECTED[lang]:
        check(needle in joined, f"{name}: text present {needle!r}")
    if template == "lesson":
        check("1." in joined and "2." in joined, f"{name}: numbered bullets present")
    print(f"checked {name}: {os.path.getsize(path)//1024} KiB")

if failures:
    sys.exit(f"FAIL: {len(failures)} golden checks failed")
print("OK: all 10 golden files pass")
