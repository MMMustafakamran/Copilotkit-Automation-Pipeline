# Copilotkit Automation Pipeline

A QA pipeline for the CopilotKit docs. Each doc page's code is implemented verbatim in a small harness, every page is tested, and every page that works is filmed.

## The pipeline

1. Build the harness from the docs, verbatim.
2. Probe every page; set its status; log failing pages in `FINDINGS.md`.
3. CI films the pages that work (status ✅). Each clip: docs page → the code in VS Code → the demo.
4. A person watches every clip. Clip review is never automated.
5. `2-shared/qa-kit/pages/deliver.py` copies the clips that person approved to `3-output/<date>/deliver/`. Uploading is done by hand.

Steps and rules: `2-shared/rules/flows/` and `2-shared/rules/CORE.md`.

## Layout

```
registry.json                  every repo: folder, GitHub name, docs URL, ports, keys, CI settings
REPOS.md                       generated from the registry
1-frameworks/<framework>/<ui>/ one harness per framework and frontend, each its own GitHub repo (gitignored here)
2-shared/rules/                CORE.md · flows/ · packs/ · INDEX.md · PORTS.md (generated)
2-shared/qa-kit/               shared tooling: sync.sh, registry.py, doctor.py, recorder/, ci/, pages/, tools/
3-output/<YYYY-MM-DD>/         runs/ deliver/ for one daily cycle (media is never committed)
4-private/                     never committed: keys
```

Each framework harness is its own GitHub repo and its folder is gitignored here. The four `1-frameworks/openai-agents-python/` harnesses (`react`, `react-native`, `vue`, `angular`) are the references a new harness is copied from, one per frontend. Every harness is linked here as a git submodule once its repo is pushed, the references included: clone with `git clone --recurse-submodules` (or run `git submodule update --init` after cloning).

`CLAUDE.md` (here and in each harness) loads the rules for anyone working on this repo with Claude Code.

## Three commands

- `bash 2-shared/qa-kit/sync.sh [<repo dir>]`: regenerate everything derived from the registry, then vendor rules and tooling into each harness's `.qa/` and `autorecorder/core/`.
- `python 2-shared/qa-kit/registry.py gen`: only the generated files (`REPOS.md`, `PORTS.md`, each harness's `CLAUDE.md` and `daily.yml`).
- `python 2-shared/qa-kit/doctor.py`: fails when a copy has drifted from its source, when a page that isn't ✅ has a clip, or when a ❌/⚠️ page has no finding number.

## State

- `1-frameworks/openai-agents-python/react` is the first harness in this workspace. Other frameworks are added the same way: add an entry to `registry.json`, put the harness under `1-frameworks/<fw>/<ui>/`, use the same `autorecorder/cli.ts` and `cli-render.ts`, give only ✅ pages a clip in `assignment.json`, then run `sync.sh` and `doctor.py`.
- Dispatch `mode=probe` once on a new harness before its first filming run.
