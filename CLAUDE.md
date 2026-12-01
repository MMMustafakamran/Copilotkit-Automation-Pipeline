# Copilotkit Automation Pipeline

QA harnesses for CopilotKit docs: implement each doc page's snippets verbatim, find where the docs break, and record a clip of every page that works. Fixes that hide a doc defect are banned.

A clip shows three things: the docs page, the code in the IDE, and the demo. Failing pages are probed, given a status and logged in `FINDINGS.md`; only working pages get a clip.

**Every clip is watched by a person before it is uploaded.** Never review, score or summarise a recorded clip, and never build anything that does: no review scripts, no per-clip logs or screenshots, no step tracking in the recorder. You may film, list and copy clips. Approved clips are collected in `3-output/<date>/deliver/`; the owner uploads them by hand.

## Layout

```
registry.json                  every harness: folder, docs URL, ports, keys, CI settings
REPOS.md                       generated from the registry (never edited)
1-frameworks/<framework>/<ui>/ one harness per framework and frontend, each its own GitHub repo (gitignored here)
2-shared/rules/                CORE.md (always loaded) · flows/ · packs/ · INDEX.md · PORTS.md (generated)
2-shared/qa-kit/               shared tooling, master copy: sync.sh, registry.py, doctor.py, recorder/, ci/, pages/, tools/
2-shared/team-doc/             the team's QA status document (team-testing-doc.docx): page statuses for a new harness come from it, not from probes
3-output/<YYYY-MM-DD>/         runs/ deliver/ for one daily cycle (media never committed)
4-private/                     never committed: .env (keys)
```

**Each framework harness is its own GitHub repo**, named by its `repo` in `registry.json`. Its folder is gitignored in this repo: commit and push inside the harness folder, never here. The four `1-frameworks/openai-agents-python/` harnesses (`react`, `react-native`, `vue`, `angular`) are the references a new harness is copied from, one per frontend. Every harness is linked here as a git submodule once its repo is pushed (`git submodule add <repo url> 1-frameworks/<fw>/<ui>`), the references included: clone with `git clone --recurse-submodules` (or run `git submodule update --init` after cloning).

Harness layout: `frontend/` or `my-copilot-app/` (one route per doc page) · `backend/` · `doc-snapshot/` · `autorecorder/` (`config/` and `actions/` are the harness's own; `core/` is generated) · `assignment.json` (one record per page: status, findings, and for a working page its clip) · `FINDINGS.md` · `ci/write-env.sh` · `start-all.sh` · `.qa/`, `CLAUDE.md` and `.github/workflows/daily.yml` (generated, never edited).

## Three commands

- `bash 2-shared/qa-kit/sync.sh [<harness dir>]`: regenerate everything derived from the registry, then vendor rules and tooling into each harness's `.qa/` and `autorecorder/core/`.
- `python 2-shared/qa-kit/registry.py gen`: only the generated files (`REPOS.md`, `PORTS.md`, each harness's `CLAUDE.md` and `daily.yml`).
- `python 2-shared/qa-kit/doctor.py`: fails when a copy has drifted from its source (stale `.qa/`, edited core, a table that disagrees with the registry), when a page that isn't ✅ has a clip, or when a ❌/⚠️ page has no finding number. Run it before every commit and at the end of every job.

A fact is written once. Harness identity and ports: `registry.json`. A page's result: its entry in `assignment.json`. Behaviour: `2-shared/rules/`. Shared code: `2-shared/qa-kit/`. Everything else is generated or checked by `doctor`.

## Rules

Only the core is loaded here. Open the flow or pack for the job at hand (the table at the top of the core says which).

@2-shared/rules/CORE.md
