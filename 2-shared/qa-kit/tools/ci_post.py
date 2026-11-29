#!/usr/bin/env python3
"""The run summary of a CI filming run.

  python tools/ci_post.py --videos autorecorder/videos --out out/run [--drift out/run/drift/drift.md] [--versions out/run/versions.md]

Writes <out>/summary.md: how many takes passed or failed (with the error of each failed take), the doc
drift report and the versions report. It does not look at the clips: every clip is watched by a person.
Exit 0 unless the script itself breaks.
"""
import argparse
import json
import os
import sys
from pathlib import Path


def record_md(videos):
    p = videos / "RECORD_RESULTS.json"
    if not p.exists():
        return "_no RECORD_RESULTS.json (recorder did not finish)_\n"
    r = json.loads(p.read_text(encoding="utf-8"))
    md = f"{r.get('passed', 0)} passed, {r.get('failed', 0)} failed (only working pages are filmed: a failed take means the page stopped working, or a glitch).\n"
    bad = [x for x in r.get("results", []) if not x.get("success")]
    if bad:
        md += "\n| Page | Clip | Error |\n|---|---|---|\n"
        for x in bad:
            err = (x.get("error") or "").replace("|", "\\|").replace("\n", " ")[:220]
            md += f"| {x.get('id')} | {x.get('filename', '')} | {err} |\n"
    return md


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", type=Path, default=Path("."))
    ap.add_argument("--videos", type=Path, default=Path("autorecorder/videos"))
    ap.add_argument("--out", type=Path, default=Path("out/run"))
    ap.add_argument("--drift", type=Path, help="drift.md to include")
    ap.add_argument("--versions", type=Path, help="versions.md to include")
    ap.add_argument("--title", default=os.environ.get("GITHUB_REPOSITORY", "QA run"))
    a = ap.parse_args()
    root, out = a.root.resolve(), a.out.resolve()
    videos = a.videos if a.videos.is_absolute() else (root / a.videos)
    out.mkdir(parents=True, exist_ok=True)

    md = [f"# {a.title} daily run\n"]
    md.append("## Recording\n\n" + record_md(videos))
    if a.drift and a.drift.exists():
        md.append(a.drift.read_text(encoding="utf-8"))
    else:
        md.append("## Doc drift\n\n_drift report missing: drift unknown, every page was recorded_\n")
    if a.versions and a.versions.exists():
        md.append(a.versions.read_text(encoding="utf-8"))
    else:
        md.append("## Versions\n\n_versions report missing: the committed lockfiles were installed_\n")
    text = "\n".join(md) + "\n"
    (out / "summary.md").write_text(text, encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
