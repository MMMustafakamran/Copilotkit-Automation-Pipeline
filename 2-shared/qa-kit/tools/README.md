# tools/

Steps shared by every repo (run from the repo root, from its synced `.qa/tools/`).

| Tool | Where | What it does |
|---|---|---|
| `drift.mjs` | CI plan job, and locally | Doc drift vs `doc-snapshot/`; holds changed pages (`rules/packs/drift.md`). |
| `versions.mjs` | CI plan job | What a new reader installs today: `@copilotkit/*` / `@ag-ui/*` (npm) and `copilotkit` / `ag-ui-*` (PyPI) at latest, the rest within range; writes the lockfiles every shard installs. |
| `ci_post.py` | CI report job | The run summary (takes passed / failed, drift, versions). It does not look at the clips. |
| `probe.mts` | local, and CI `mode=probe` | Fast headless probe of a page (AUTORECORDER §0): same checks as a take, no doc tour, no humanizing. Covers every page, working or not. |
| `smoke.mts` | CI `mode=smoke`, and locally | Opens every page's demo URL once, headless, and reports HTTP, framework error overlays, page/console errors and failed requests. No prompt, no model calls. Used after a build, before the first recording run. |
| `probe_summary.py` | CI `mode=probe` | One table of probe results per run. |
| `sidebar_order.mjs` | local | Crawls the live docs sidebar into `doc-snapshot/sidebar-order.json` (page, group, order): used to see which pages sit under the Backend heading (QA-RULES §9). |
| `warm_graphs.py` | CI | Warms LangGraph graphs before recording. |
| `landing/landing.mts` | local (from `autorecorder/`) | React and Vue harness landing page, same shape as the Angular introduction: `/` introduction (connection check, ports, pages), sidebar of every doc page, `/docs/<id>` with the page's Try it (the recorder's prompt), doc and demo links, and the files it runs (the recorder's IDE tabs, read off disk when shown). Writes `landing.json` (recorder pages + `assignment.json` + `registry.json`) and copies the UI from `landing/react/`, `landing/vue/` and `landing/shared/`, each file marked GENERATED. Rerun it after a recorder page, status or note changes; `--check` exits 1 when `landing.json` is stale. The quickstart lives at `/quickstart`. Never filmed. |
