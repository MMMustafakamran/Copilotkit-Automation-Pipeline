# qa-kit

Shared tooling for the CopilotKit docs harnesses. The master copy lives here; `sync.sh` vendors it into each repo's `.qa/` (repos stay self-contained: no links, no sibling imports). Rules: [../rules/CORE.md](../rules/CORE.md). Version: [VERSION](VERSION).

| Path | What | Runs |
|---|---|---|
| `sync.sh` | regenerates the registry outputs, then mirrors `rules/` + the folders below into `<repo>/.qa/` and `recorder/core/` into `<repo>/autorecorder/core/` | local |
| `registry.py` | `registry.json` → `REPOS.md`, `rules/PORTS.md`, each repo's `CLAUDE.md` and `daily.yml` | local |
| `doctor.py` | fails when a copy has drifted from its source, when a page that isn't ✅ has a clip, or when a repo holds files this pipeline does not use | local, before every commit |
| [ci/](ci/README.md) | the workflow templates | rendered into each repo |
| [recorder/](recorder/README.md) | recorder core (the only place core is edited), [ADAPT.md](recorder/ADAPT.md) | CI + local |
| [tools/](tools/README.md) | `drift.mjs`, `versions.mjs`, `probe.mts`, `probe_summary.py`, `ci_post.py`, `sidebar_order.mjs`, `warm_graphs.py` | CI + local |
| [pages/](pages/SCHEMA.md) | the `assignment.json` schema and `deliver.py` (copies the clips a person approved, for the owner's manual upload) | local |

## What sync does

- Copies every `*.md` under `2-shared/rules/` and the three tool folders, writes `.qa/VERSION` (version + content hash), prints `+` added / `~` changed / `-` removed per file. `.qa/` is managed: files no longer in the source are removed. Never edit `.qa/` in a repo.
- Never copies secrets (`*.env`, key files), caches or `out/` folders.
- `recorder/core/` is written to `<repo>/autorecorder/core/`. Guard: a repo core file is replaced only if its content is the master's, or the repo's `CORE_MANIFEST.json` entry; anything else is a local edit, so that repo's core is left alone and sync exits 1 (`--force-core` discards the edit).
- After changing core: `node recorder/scripts/core-manifest.mjs --write`, sync every repo, `npx tsc --noEmit` in each.

## Where a run goes

CI uploads one artifact `run-<YYYY-MM-DD>` per repo. Download it to `3-output/<date>/runs/<repo>/r<runid>` and read `summary.md`, `drift/drift.md` and `versions.md` first. A person watches the clips; delivery: the flows in `../rules/flows/`.
