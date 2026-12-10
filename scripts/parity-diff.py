#!/usr/bin/env python3
"""Parity P0 diff: compare parity-out/*.png (live) against azslides-design/shots/*.jpg.

Score = % of pixels whose max RGB channel difference exceeds 24, after
resizing the live shot to the design shot size when they differ.
Known intentional deviations (docs/DEV_PLAN_PARITY.md §8: PPTX-only copy,
real user data) still count here — the baseline is a before-picture, and
rows are read with that list in mind.

Run: bun run parity:shots first, then: python3 scripts/parity-diff.py
Env: DESIGN_DIR (default /data/shared_openbot_data/azslides-design)
Out: parity-out/baseline.md (+ stdout table)
"""
import json
import os
import statistics
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "parity-out")
DESIGN = os.environ.get("DESIGN_DIR", "/data/shared_openbot_data/azslides-design")
SHOTS = os.path.join(DESIGN, "shots")
THRESHOLD = 24


def diff_pct(live_path: str, design_path: str) -> tuple[float, str]:
    design = Image.open(design_path).convert("RGB")
    live = Image.open(live_path).convert("RGB")
    note = ""
    if live.size != design.size:
        note = f"resized {live.size} -> {design.size}"
        live = live.resize(design.size)
    # Downsample very tall full-page shots for speed (score stays comparable).
    if design.height > 4000:
        h = 4000
        design = design.resize((design.width, h))
        live = live.resize((design.width, h))
    a = live.tobytes()
    b = design.tobytes()
    diffs = 0
    # Per-pixel max channel diff > threshold.
    for i in range(0, len(a), 3):
        if abs(a[i] - b[i]) > THRESHOLD or abs(a[i + 1] - b[i + 1]) > THRESHOLD or abs(a[i + 2] - b[i + 2]) > THRESHOLD:
            diffs += 1
    total = len(a) // 3
    return (diffs / total * 100 if total else 100.0), note


def main() -> int:
    report_path = os.path.join(OUT, "report.json")
    if not os.path.exists(report_path):
        print("parity-out/report.json missing — run scripts/parity-shots.mjs first", file=sys.stderr)
        return 1
    report = json.load(open(report_path))
    rows = []
    blocked = []
    for job in report["jobs"]:
        shot = job["shot"]
        design_file = os.path.join(SHOTS, f"{shot}.jpg")
        if job["status"] != "ok":
            blocked.append((shot, job.get("reason") or "blocked"))
            continue
        live_file = os.path.join(OUT, job.get("file") or f"{shot}.png")
        if not os.path.exists(design_file):
            blocked.append((shot, "design shot missing"))
            continue
        if not os.path.exists(live_file):
            blocked.append((shot, "live screenshot missing"))
            continue
        pct, note = diff_pct(live_file, design_file)
        rows.append((pct, shot, note))

    rows.sort(reverse=True)
    ok = [r[0] for r in rows]
    lines = []
    lines.append("# AzSlides parity baseline (P0)")
    lines.append("")
    lines.append(f"Generated from `parity-out/report.json` ({report.get('generatedAt', '?')}) by `scripts/parity-diff.py`.")
    lines.append(f"Score = % pixels differing from design shot by more than {THRESHOLD}/255 per channel (lower = closer).")
    lines.append("Intentional deviations (PPTX-only copy, real data) still count — see docs/DEV_PLAN_PARITY.md §8.")
    lines.append("")
    if ok:
        lines.append(
            f"Captured & compared: {len(rows)} · median diff {statistics.median(ok):.1f}% · "
            f"mean {statistics.mean(ok):.1f}% · best {min(ok):.1f}% · worst {max(ok):.1f}%"
        )
        lines.append("")
    lines.append("## Worst first")
    lines.append("")
    lines.append("| Diff % | Shot | Note |")
    lines.append("|---:|---|---|")
    for pct, shot, note in rows:
        lines.append(f"| {pct:.1f} | {shot} | {note} |")
    lines.append("")
    lines.append(f"## Blocked ({len(blocked)}) — state not reachable in local dev env")
    lines.append("")
    lines.append("| Shot | Reason |")
    lines.append("|---|---|")
    for shot, reason in blocked:
        lines.append(f"| {shot} | {reason} |")
    lines.append("")

    out = "\n".join(lines)
    with open(os.path.join(OUT, "baseline.md"), "w") as f:
        f.write(out)
    print(out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
