#!/usr/bin/env python3
"""Workspace doctor: is every copy of a fact still equal to its source?

  python 2-shared/qa-kit/doctor.py [--repo <fw>/<ui>]      exit 1 when anything is wrong

Checks
  registry   generated files (REPOS.md, rules/PORTS.md, each harness's CLAUDE.md and daily.yml) match registry.json;
             no reserved port, no port used by two repos
  rules      every section ID is in rules/INDEX.md exactly once; every `QA-RULES §8a`-style citation in
             rules/ names a section that exists; every relative link resolves
  per repo   .qa/ equals the master (rules + qa-kit, same exclusions as sync.sh); autorecorder/core/ equals
             qa-kit/recorder/core/; start-all.sh uses only ports the registry lists;
             only working (✅) pages have a clip; every ❌/⚠️ page has its FINDINGS.md numbers;
             the recorder CLI films working pages only
Repos listed in the registry whose folder is not in this workspace are skipped (listed once).
"""
import fnmatch, json, re, subprocess, sys
from pathlib import Path

KIT = Path(__file__).resolve().parent
WS = KIT.parent.parent
RULES = KIT.parent / "rules"
PARTS = ["recorder", "pages", "tools"]
FAMS = "QA-RULES|AUTORECORDER|DRIFT"
problems, notes = [], []


def bad(area, msg):
    problems.append(f"[{area}] {msg}")


def excluded(rel):
    """Mirror of sync.sh `excluded` (paths relative to a source part)."""
    b = rel.rsplit("/", 1)[-1]
    if any(s in "/" + rel + "/" for s in ("/out/", "/recorder/core/", "/__pycache__/", "/node_modules/", "/.cache/",
                                         "/.git/")):
        return True
    pats = ["*.env", "*.env.*", ".env*", "*key*.txt", "*.pem", "*.key", "*.pyc", ".DS_Store", "Thumbs.db"]
    return any(fnmatch.fnmatch(b, p) for p in pats)


def norm(p):
    return p.read_bytes().replace(b"\r\n", b"\n")


def master_files():
    out = {}
    for f in RULES.rglob("*.md"):
        out["rules/" + f.relative_to(RULES).as_posix()] = f
    for part in PARTS:
        for f in (KIT / part).rglob("*"):
            rel = part + "/" + f.relative_to(KIT / part).as_posix()
            if f.is_file() and not excluded(rel):
                out[rel] = f
    return out


# ------------------------------------------------------------------ registry
def check_registry(only):
    args = [sys.executable, "-X", "utf8", str(KIT / "registry.py"), "check"] + (["--repo", only] if only else [])
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf8")
    for line in r.stdout.splitlines():
        if line.startswith("ports: known clash"):
            notes.append(line)
        elif line.strip():
            bad("registry", line + ("  -> run: python 2-shared/qa-kit/registry.py gen" if line.startswith("stale") else ""))


# ------------------------------------------------------------------ rules
def check_rules():
    heads = {}
    for f in RULES.rglob("*.md"):
        if f.name in ("INDEX.md", "PORTS.md"):
            continue
        for m in re.finditer(r"(?m)^## ((?:%s) §\d+[a-z]?|WORKFLOW \w+|Flow [AB])\.? " % FAMS, f.read_text(encoding="utf8")):
            heads.setdefault(m.group(1), []).append(f.relative_to(RULES).as_posix())
    # flows carry their id in the title line
    for flow, sid in (("flows/new-framework.md", "Flow A"), ("flows/testing-day.md", "Flow B")):
        if (RULES / flow).exists():
            heads.setdefault(sid, []).append(flow)
    index = (RULES / "INDEX.md").read_text(encoding="utf8") if (RULES / "INDEX.md").exists() else ""
    if not index:
        bad("rules", "rules/INDEX.md is missing")
    for sid, files in heads.items():
        if len(files) > 1:
            bad("rules", f"section {sid} exists in {len(files)} files: {', '.join(files)}")
        n = len(re.findall(r"\| %s\. " % re.escape(sid), index))
        if n != 1:
            bad("rules", f"section {sid} is listed {n} times in rules/INDEX.md (expected 1)")
    for m in re.finditer(r"\| ((?:%s) §\d+[a-z]?|WORKFLOW \w+|Flow [AB])\. [^|]*\| \[([^\]]+)\]" % FAMS, index):
        if m.group(1) not in heads:
            bad("rules", f"rules/INDEX.md lists {m.group(1)} but no file has that section")
        elif heads[m.group(1)][0] != m.group(2):
            bad("rules", f"rules/INDEX.md says {m.group(1)} is in {m.group(2)}, it is in {heads[m.group(1)][0]}")
    for f in RULES.rglob("*.md"):
        text = f.read_text(encoding="utf8")
        rel = f.relative_to(WS).as_posix()
        for m in re.finditer(r"\b(%s) §(\d+[a-z]?)" % FAMS, text):
            if f"{m.group(1)} §{m.group(2)}" not in heads:
                bad("rules", f"{rel} cites {m.group(1)} §{m.group(2)}, which does not exist")
        for m in re.finditer(r"\]\(([^)#\s]+)(?:#[^)]*)?\)", text):
            t = m.group(1)
            if re.match(r"[a-z]+:", t) or "…" in t or " " in t or t == "doc url":
                continue
            if not (f.parent / t).exists():
                bad("rules", f"{rel}: link to {t} does not resolve")


# ------------------------------------------------------------------ per repo
def check_repo(name, reg):
    folder = WS / "1-frameworks" / name
    r = reg["repos"][name]
    area = name
    # .qa mirror
    qa, master = folder / ".qa", master_files()
    if not qa.is_dir():
        bad(area, ".qa/ is missing  -> run: bash 2-shared/qa-kit/sync.sh 1-frameworks/" + name)
    else:
        diff = [rel for rel, src in master.items() if not (qa / rel).is_file() or norm(qa / rel) != norm(src)]
        extra = [f.relative_to(qa).as_posix() for part in ["rules"] + PARTS if (qa / part).is_dir()
                 for f in (qa / part).rglob("*") if f.is_file() and "__pycache__" not in f.parts
                 and f.relative_to(qa).as_posix() not in master]
        if diff or extra:
            ex = ", ".join((diff + extra)[:4]) + (" …" if len(diff) + len(extra) > 4 else "")
            bad(area, f".qa/ is stale: {len(diff)} file(s) differ from the master, {len(extra)} extra ({ex})  -> run sync.sh")
    # core mirror
    mc, rc = KIT / "recorder" / "core", folder / "autorecorder" / "core"
    if rc.is_dir():
        cd = [f.relative_to(mc).as_posix() for f in mc.rglob("*") if f.is_file()
              and (not (rc / f.relative_to(mc)).is_file() or norm(rc / f.relative_to(mc)) != norm(f))]
        ce = [f.relative_to(rc).as_posix() for f in rc.rglob("*") if f.is_file() and not (mc / f.relative_to(rc)).is_file()]
        if cd or ce:
            bad(area, f"autorecorder/core/ differs from qa-kit/recorder/core: {', '.join((cd + ce)[:5])}"
                      "  -> move the change into qa-kit, then sync")
    # ports
    sa = folder / "start-all.sh"
    if sa.exists():
        used = set()
        for line in sa.read_text(encoding="utf8", errors="replace").splitlines():
            if line.lstrip().startswith("#"):
                continue
            line = line.split("  # ")[0]
            used |= {int(p) for p in re.findall(r"(?:--port[= ]|\bPORT=|localhost:|0\.0\.0\.0:)(\d{4,5})\b", line)}
        unknown = sorted(p for p in used if str(p) not in r["ports"])
        if unknown:
            bad(area, f"start-all.sh uses port(s) {unknown} that registry.json does not list for this repo")
    # page records
    af = folder / "assignment.json"
    if not af.exists():
        bad(area, "assignment.json is missing"); return
    a = json.loads(af.read_text(encoding="utf8"))
    ftext = (folder / "FINDINGS.md").read_text(encoding="utf8") if (folder / "FINDINGS.md").exists() else ""
    fnums = {int(n) for n in re.findall(r"#(\d+)\b", ftext)}
    for p in a.get("pages", []):
        clips = [l for l in p.get("links") or [] if l.get("clip")]
        pid, st = p.get("id"), p.get("status")
        live = not p.get("excluded") and p.get("reachable") != "none"
        if st != "✅" and clips:
            bad(area, f"page {pid} is {st} but has a clip ({clips[0]['clip']}): only working pages are filmed")
        if st in ("❌", "⚠️") and live and not p.get("findings"):
            bad(area, f"page {pid} is {st} with no FINDINGS.md number in `findings`")
        for n in p.get("findings") or []:
            if ftext and n not in fnums:
                bad(area, f"page {pid} cites FINDINGS.md #{n}, which is not in FINDINGS.md")
    rec = folder / "autorecorder"
    cli = (rec / "cli.ts").read_text(encoding="utf8", errors="replace") if (rec / "cli.ts").exists() else ""
    if cli and "splitWorking" not in cli:
        bad(area, "autorecorder/cli.ts does not use core/working.ts (splitWorking): it would try to film pages that are not ✅")


def main():
    sys.stdout.reconfigure(encoding="utf8")
    only = sys.argv[sys.argv.index("--repo") + 1] if "--repo" in sys.argv else None
    reg = json.loads((WS / "registry.json").read_text(encoding="utf8"))
    if only and only not in reg["repos"]:
        print(f"{only} is not in registry.json"); return 1
    check_registry(only)
    check_rules()
    here, absent = [], []
    for name in reg["repos"]:
        if only and name != only:
            continue
        (here if (WS / "1-frameworks" / name).is_dir() else absent).append(name)
    for name in here:
        check_repo(name, reg)
    for n in notes:
        print("note:", n)
    if absent:
        print("note: not in this workspace, skipped:", ", ".join(absent))
    for p in problems:
        print("FAIL", p)
    print(f"doctor: {len(here)} repo(s) checked, {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
