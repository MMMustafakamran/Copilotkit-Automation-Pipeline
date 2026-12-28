#!/usr/bin/env python3
"""registry.json -> everything that used to be a hand-kept copy of it.

  python 2-shared/qa-kit/registry.py gen   [--repo <fw>/<ui>] [--force]   write the generated files (a file
                                             without the generator's marker is hand-written: kept unless --force)
  python 2-shared/qa-kit/registry.py check [--repo <fw>/<ui>]   exit 1 if any generated file is stale
  python 2-shared/qa-kit/registry.py render <fw>/<ui>           print that repo's daily.yml (no write)

Generated (never edit by hand):
  <workspace>/REPOS.md                        repo map: repo, branch, docs, ports
  2-shared/rules/PORTS.md                     port table (vendored into each repo with the rules)
  <repo>/CLAUDE.md                            context for working on that harness: imports the core rules, lists ports and keys
  <repo>/.github/workflows/daily.yml          from 2-shared/qa-kit/ci/daily.<template>.yml.tmpl
Only repos whose folder exists under 1-frameworks/ get the two per-repo files.
"""
import json, os, re, sys
from pathlib import Path

KIT = Path(__file__).resolve().parent
WS = KIT.parent.parent
REG = WS / "registry.json"
MARK = "registry.py"   # every generated file names its generator


def load():
    return json.loads(REG.read_text(encoding="utf8"))


def port_problems(reg):
    """Reserved ports and ports used by two repos. Returns a list of strings (empty = fine)."""
    out, seen = [], {}
    for name, r in reg["repos"].items():
        for p in r["ports"]:
            p = int(p)
            if p in reg["reservedPorts"]:
                out.append(f"{name}: port {p} is reserved (never 3000/8000)")
            if p in seen and seen[p] != name:
                pair = tuple(sorted((seen[p], name)))
                out.append(f"CLASH: port {p} is used by {pair[0]} and {pair[1]}")
            seen.setdefault(p, name)
    return out


def port_span(ports):
    ps = sorted(int(p) for p in ports)
    runs, start, prev = [], ps[0], ps[0]
    for p in ps[1:] + [None]:
        if p is None or p != prev + 1:
            runs.append(str(start) if start == prev else f"{start}-{prev}")
            start = p
        prev = p
    return " · ".join(runs)


def repos_md(reg):
    rows = []
    for name, r in reg["repos"].items():
        # A repo entry's own `owner` overrides the top-level one; its row then names the owner.
        repo = f"{r['owner']}/{r['repo']}" if r.get("owner") and r["owner"] != reg["owner"] else r["repo"]
        rows.append(f"| `1-frameworks/{name}` | {repo} | {r['branch']} | "
                    f"[docs]({r['docs']}) | {port_span(r['ports'])} | {r['state']} |")
    return ("# Repos\n\nGenerated from [registry.json](registry.json) by `python 2-shared/qa-kit/registry.py gen`. "
            "Do not edit: change the registry.\n\n"
            f"GitHub owner: `{reg['owner']}` unless the row names another. One repo per framework and frontend. Only working pages are filmed. Rules: "
            "[2-shared/rules/CORE.md](2-shared/rules/CORE.md).\n\n"
            "| Folder | Repo | Branch | Docs | Ports | State |\n"
            "|---|---|---|---|---|---|\n" + "\n".join(rows) + "\n"
            + "\nTemplate to copy for a new framework, by frontend: "
            + ", ".join(f"{ui} → `{t}`" for ui, t in reg["templates"].items()) + ".\n")


def ports_md(reg):
    rows = []
    for name, r in reg["repos"].items():
        first = True
        for p, role in sorted(r["ports"].items(), key=lambda kv: int(kv[0])):
            rows.append(f"| {r['repo'] + ' (`' + name + '`)' if first else ''} | {p} | {role} |")
            first = False
    return ("# Ports\n\nGenerated from `registry.json` (`python 2-shared/qa-kit/registry.py gen`). Do not edit.\n\n"
            f"Never {' / '.join(map(str, reg['reservedPorts']))} (QA-RULES §4). A new repo takes a free block and is "
            "added to the registry first.\n\n| Repo | Port | Role |\n|---|---|---|\n" + "\n".join(rows) + "\n")


def claude_md(reg, name):
    r = reg["repos"][name]
    ports = "\n".join(f"  - **{p}**: {role}" for p, role in sorted(r["ports"].items(), key=lambda kv: int(kv[0])))
    notes = "".join(f"- {n}\n" for n in r.get("notes", []))
    return f"""# {r['framework']} + {r['ui']} harness

<!-- GENERATED from registry.json by 2-shared/qa-kit/registry.py. Do not edit: change the registry entry. -->

Docs QA harness for CopilotKit + {r['framework']} ({r['ui']}): {r['docs']}. One route per doc page, doc code verbatim, one clip per working page. The goal is to find doc defects; fixes that hide one are banned.

## Rules

`.qa/` is the vendored copy of the shared tooling and rules (written by the sync script; never edit it here). Only the core is always loaded; open the pack for the job at hand.

@.qa/rules/CORE.md

- Building or changing a page, probing, findings: [.qa/rules/packs/build.md](.qa/rules/packs/build.md)
- Recorder actions and clips: [.qa/rules/packs/clip.md](.qa/rules/packs/clip.md)
- Doc drift and versions: [.qa/rules/packs/drift.md](.qa/rules/packs/drift.md)

Every clip is watched by a person before it is uploaded. Never review, score or summarise a recorded clip, and never build anything that does.

## This harness

- Ports (never 3000 / 8000):
{ports}
- Keys: {', '.join('`' + k + '`' for k in r['keys'])}. Names in `.env.example`; values in gitignored env files locally and GitHub secrets in CI. Never print or commit them.
{notes}- Start everything: `bash start-all.sh`. Recorder: `autorecorder/` (`npm run record -- --pages=<id>`, `doctor`); `autorecorder/core/` is generated, never edited here.
- `assignment.json` is the single record per page: status, findings, and for a working page its clip.

## Working from this repo alone

The rules mention files of the pipeline workspace (`registry.json`, `2-shared/qa-kit/sync.sh`, `registry.py`, `3-output/`). Without that workspace:
- Shared tools are in `.qa/`: `python .qa/pages/deliver.py`, `node .qa/tools/drift.mjs`, `npx tsx ../.qa/tools/probe.mts` (from `autorecorder/`).
- Put downloaded CI runs and approved clips in `out/<YYYY-MM-DD>/runs/` and `out/<YYYY-MM-DD>/deliver/` (gitignored), in place of `3-output/<date>/`.
- Ports, CI settings, the rules and `autorecorder/core/` are set in the pipeline workspace: never edit them here; ask the owner.
"""


def job_env(r, ci):
    """Env of the record and probe jobs: secrets under their own name, the Gemini pool's keys, literal extras.

    ci.secretsEnv  keys exported under their own name (default: every key in `keys`; with geminiPool,
                   minus GEMINI_POOL_KEYS and OPENAI_API_KEY, which reach the pool instead)
    ci.geminiPool  true: start-all.sh runs tools/gemini_pool.py (port = the `ports` entry whose role names
                   the Gemini pool); it gets the pool keys (else GEMINI_API_KEY) and OpenAI as last-resort fallback
    ci.env         {NAME: value}: literal extra job env (a value may be a ${{ }} expression)
    """
    pool = ci.get("geminiPool")
    direct = ci.get("secretsEnv") or [k for k in r["keys"]
                                      if not (pool and k in ("GEMINI_POOL_KEYS", "OPENAI_API_KEY"))]
    lines = [f"      {k}: ${{{{ secrets.{k} }}}}" for k in direct]
    if pool:
        port = next((p for p, role in r["ports"].items() if "gemini" in role.lower()), "?")
        lines += [f"      # HARNESS: Gemini key/model pool (tools/gemini_pool.py on :{port}, started by start-all.sh): "
                  "Gemini key(s) first, OpenAI only as the last-resort fallback.",
                  "      GEMINI_POOL_KEYS: ${{ secrets.GEMINI_POOL_KEYS || secrets.GEMINI_API_KEY }}",
                  "      GEMINI_POOL_OPENAI_KEY: ${{ secrets.OPENAI_API_KEY }}"]
    lines += [f"      {k}: {v}" for k, v in (ci.get("env") or {}).items()]
    return "\n".join(lines)


def render_ci(reg, name):
    r = reg["repos"][name]; ci = r.get("ci")
    if not ci:  # no CI settings: the repo gets no daily.yml
        return None
    tmpl = KIT / "ci" / f"daily.{ci['template']}.yml.tmpl"
    if not tmpl.exists():
        return None
    npm, uv = ci["npm"], ci.get("uv", [])
    fe = sorted({str(p)[0] + "???" for p, role in r["ports"].items() if role.startswith("frontend") or "ng serve" in role})
    note = f"; {ci['syncNote']}" if ci.get("syncNote") else ""
    uv_steps = "\n".join(
        f"      - name: Sync {d} (uv, {note.lstrip('; ') or 'runner Python 3.13'})\n        env:\n          UV_PYTHON_DOWNLOADS: never\n"
        f"        run: cd {d} && uv sync --python \"$(command -v python3.13 || command -v python3)\"" for d in uv)
    # .NET agents (optional `ci.dotnet`: project dirs): the SDK from actions/setup-dotnet, then a restore per dir.
    dotnet = ci.get("dotnet") or []
    dotnet_steps = ("      - uses: actions/setup-dotnet@v4\n        with:\n          dotnet-version: '" + ci.get("dotnetVersion", "10.0.x") + "'\n"
                    + "\n".join(f"      - name: Restore {d} (dotnet)\n        run: cd {d} && dotnet restore" for d in dotnet)) if dotnet else ""
    vals = {
        "REPO": r["repo"], "FOLDER": name, "SHARDS": str(ci.get("shards", 5)),
        "NPM_CSV": ",".join(npm), "UV_CSV": ",".join(uv), "NPM_DIRS": " ".join(npm),
        "SECRETS_ENV": job_env(r, ci),
        "LOCK_PATHS": "\n".join(f"            {d}/package-lock.json" for d in npm + ["autorecorder"]),
        "NM_PATHS": "\n".join(f"            {d}/node_modules" for d in npm + ["autorecorder"]),
        "LOCK_HASH": ", ".join(f"'{d}/package-lock.json'" for d in npm + ["autorecorder"]),
        "UV_SYNC_STEPS": uv_steps, "DOTNET_STEPS": dotnet_steps, "HEALTH": " ".join(ci["health"]), "FRONTEND_PORT": "|".join(fe),
        "ENV_SCRIPT": ci.get("envScript", "ci/write-env.sh"),
        "PROBE_SHARDS": str(ci.get("probeShards", 5)), "PROBE_TIMEOUT": str(ci.get("probeTimeout", 60)),
        # react-native template only (unused by the web template): the app dir the APK is built from,
        # and the Metro port (the `ports` entry whose role names Metro) that must come up.
        "APP_DIR": ci.get("appDir", ""),
        "METRO_PORT": next((p for p, role in r["ports"].items() if "metro" in role.lower()), ""),
    }
    flags = {"filmBlockedInput": bool(ci.get("filmBlockedInput"))}
    text = tmpl.read_text(encoding="utf8")
    text = re.sub(r"(?m)^@@include (\w+)@@$",
                  lambda m: (KIT / "ci" / f"{m.group(1)}.{ci['template']}.yml.part").read_text(encoding="utf8")[:-1], text)
    # @@if <flag>@@ ... @@endif@@, each on a line of its own (no nesting): kept only when the ci flag is on.
    text = re.sub(r"(?ms)^@@if (\w+)@@\n(.*?)^@@endif@@\n", lambda m: m.group(2) if flags[m.group(1)] else "", text)
    # A line holding only a placeholder that renders empty is dropped (no blank-line noise).
    text = re.sub(r"(?m)^[ \t]*@@([A-Z_]+)@@\n", lambda m: m.group(0) if vals[m.group(1)] else "", text)
    text = re.sub(r"@@([A-Z_]+)@@", lambda m: vals[m.group(1)], text)   # one pass: values are never rescanned
    return text


def outputs(reg, only=None):
    out = {}
    if not only:
        out[WS / "REPOS.md"] = repos_md(reg)
        out[KIT.parent / "rules" / "PORTS.md"] = ports_md(reg)
    for name in reg["repos"]:
        folder = WS / "1-frameworks" / name
        # a folder without assignment.json is not a repo yet (e.g. created just before a clone)
        if (only and name != only) or not (folder / "assignment.json").is_file():
            continue
        out[folder / "CLAUDE.md"] = claude_md(reg, name)
        y = render_ci(reg, name)
        if y is not None:
            out[folder / ".github" / "workflows" / "daily.yml"] = y
    return out


def stale(reg, only=None):
    bad = []
    for p, text in outputs(reg, only).items():
        cur = p.read_text(encoding="utf8").replace("\r\n", "\n") if p.exists() else None
        if cur != text:
            bad.append(str(p.relative_to(WS)).replace("\\", "/") + (" (missing)" if cur is None else
                       " (hand-written: compare, then gen --force)" if MARK not in cur else ""))
    return bad


def main():
    args = sys.argv[1:]
    cmd = args[0] if args else "check"
    only = args[args.index("--repo") + 1] if "--repo" in args else None
    reg = load()
    if cmd == "render":
        sys.stdout.reconfigure(encoding="utf8", newline="\n")
        sys.stdout.write(render_ci(reg, args[1]) or "")
        return 0
    if cmd == "gen":
        for p, text in outputs(reg, only).items():
            p.parent.mkdir(parents=True, exist_ok=True)
            old = p.read_text(encoding="utf8").replace("\r\n", "\n") if p.exists() else None
            if old is not None and MARK not in old and "--force" not in args:
                print("KEPT (hand-written, no registry.py marker):", str(p.relative_to(WS)).replace("\\", "/"),
                      "-> compare with `registry.py render`, then gen --force")
                continue
            if old != text:
                p.write_text(text, encoding="utf8", newline="\n")
                print("wrote", str(p.relative_to(WS)).replace("\\", "/"))
        for w in port_problems(reg):
            print("ports:", w)
        return 0
    bad = stale(reg, only)
    for b in bad:
        print("stale:", b)
    probs = port_problems(reg)
    for w in probs:
        print("ports:", w)
    return 1 if bad or probs else 0


if __name__ == "__main__":
    sys.exit(main())
