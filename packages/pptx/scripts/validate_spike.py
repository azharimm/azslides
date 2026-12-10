#!/usr/bin/env python3
"""Validate the Phase 0 spike PPTX with python-pptx.

Checks the guarantees the spike exists to prove:
- file opens, 8 slides, 16:9, no picture shapes (Minimal has no bg image)
- titles / bullets / code / diagram nodes are real editable text
- speaker notes survive on slides that have notes
- diagram connector (line shape) exists on the diagram slide
"""
import glob
import sys

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

candidates = sorted(glob.glob("output/*-minimal-spike.pptx"))
if not candidates:
    candidates = sorted(glob.glob("**/output/*-minimal-spike.pptx", recursive=True))
if not candidates:
    sys.exit("FAIL: spike pptx not found (run: bun run spike)")

path = candidates[0]
prs = Presentation(path)
failures = []

def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)

check(len(prs.slides._sldIdLst) == 8, f"slide count == 8 (got {len(prs.slides._sldIdLst)})")
check(abs(prs.slide_width - 12192000) < 2000 and prs.slide_height == 6858000,
      f"16:9 size 13.333x7.5in (got {prs.slide_width}x{prs.slide_height} EMU)")

all_text = []
picture_count = 0
for i, slide in enumerate(prs.slides, 1):
    slide_texts = []
    for shape in slide.shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            picture_count += 1
        if shape.has_text_frame:
            t = shape.text_frame.text.strip()
            if t:
                slide_texts.append(t)
    all_text.append(" | ".join(slide_texts))
    notes = ""
    if slide.has_notes_slide:
        notes = slide.notes_slide.notes_text_frame.text.strip()
    print(f"slide {i}: texts={len(slide_texts)} notes_len={len(notes)}")

check(picture_count == 0, f"no picture shapes in Minimal spike (got {picture_count})")

joined = "\n".join(all_text)
for needle in [
    "Dasar Autentikasi Web",
    "Autentikasi vs otorisasi",
    "Browser", "Server", "Penyimpanan sesi",
    "kirim kredensial", "buat sesi",
    "hashPassword", "verifyPassword", "invalid_credentials",
    "Sesi vs token",
]:
    check(needle in joined, f"text present: {needle!r}")

notes_joined = []
for slide in prs.slides:
    if slide.has_notes_slide:
        notes_joined.append(slide.notes_slide.notes_text_frame.text)
check(any("kartu akses gedung" in n for n in notes_joined), "speaker notes present (slide 2)")

# diagram slide (3rd): pptxgenjs emits connectors as zero-height prstGeom=line
# autoshapes with a tailEnd arrow; verify both the shapes and the arrowhead XML.
diag = prs.slides[2]
line_shapes = [s for s in diag.shapes if s.width and s.height == 0]
check(len(line_shapes) >= 2, f"diagram connectors >= 2 (got {len(line_shapes)})")
check(all("tailEnd" in s.element.xml and 'type="triangle"' in s.element.xml for s in line_shapes),
      "diagram connectors carry triangle arrowheads (tailEnd)")

if failures:
    sys.exit(f"FAIL: {len(failures)} checks failed")
print(f"OK: {path} passes all spike checks")
