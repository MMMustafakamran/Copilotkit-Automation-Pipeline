# Core rules (always loaded)

QA harnesses for CopilotKit docs: implement each doc page's snippets verbatim, find where the docs break, and record a clip of every page that works. The harness exists to find doc defects. Any fix that hides one defeats the purpose of QA.

## How the rules are organised

This file is the only one every job loads. Add the file for the job at hand:

| Job | Also read |
|---|---|
| A framework with no harness yet | [flows/new-framework.md](flows/new-framework.md) (steps A1–A9), then the packs each step names |
| A testing day on existing frameworks | [flows/testing-day.md](flows/testing-day.md) (steps B1–B7), [packs/drift.md](packs/drift.md) |
| Building pages, probing, writing findings | [packs/build.md](packs/build.md) |
| Recorder actions and clips | [packs/clip.md](packs/clip.md) |

- Section names such as `QA-RULES §8a`, `DRIFT §3` or `Flow A8` are stable IDs, cited in rule text and code comments. [INDEX.md](INDEX.md) says which file holds each one.
- **One GitHub repo per framework harness.** `1-frameworks/<fw>/<ui>/` is its own git repo (named by its `repo` in `registry.json`) and is gitignored in this workspace repo; commit, push and run CI inside it. The `openai-agents-python` harnesses (react, react-native, vue, angular) are the references. Every harness is linked here as a git submodule once its repo is pushed.
- Repos, ports, docs URLs and keys per repo: `registry.json` at the workspace root. `REPOS.md` and [PORTS.md](PORTS.md) are generated from it.
- **Only working pages are filmed.** A failing page is built, probed, given a status and logged in `FINDINGS.md`; it gets no clip. A clip is the docs page, the code and the demo, nothing else. Finished clips are collected in `3-output/<date>/deliver/` and the owner uploads them by hand.
- **Every clip is watched by a person before it is uploaded.** Reviewing clips is never automated and never handed to a script or a model: judging whether a recording really shows the page working needs a human. Tools may film, list and copy clips; they never pass or fail one.

## QA-RULES §1. Verbatim code
- Put doc snippets in exactly as published. If a snippet fails as published, that failure is the finding. Never fix it.
- Broken pages stay broken in the harness; they are logged in `FINDINGS.md` and not filmed.
- **Never fix or hide a doc-caused error, even a cosmetic one.** No Suspense wrappers, no suppressed overlays, no silenced console errors.
- One exception: the Next.js dev "N Issues" badge is turned off (`devIndicators: false` in `next.config.ts`, marked `HARNESS`), and the recorder closes the remaining issues pill with its own close button when the demo loads (`dismissNextIssues` in `core/engine.ts`). `CopilotKitProvider`'s `Date.now()` put it on every clip, working ones too; it stays a minor note in `FINDINGS.md`.
- If a request sounds like "remove / fix this error" in a harness, ask what is meant first, or explain that the error stays visible and is logged in `FINDINGS.md`.

## QA-RULES §3. Ambiguity is a defect
Missing steps, undefined identifiers, unstated prerequisites, wrong-framework code, empty tabs: all findings.

## QA-RULES §8. Status criteria (be strict)
| Status | Use when |
|---|---|
| ✅ | The page works as documented (temperature-only case: see QA-RULES §7). |
| ⚠️ | **Only** when the page's main feature works but there is a minor defect. |
| ❌ | The page's main feature does not work as documented. |

Lesson learned: many rows were marked ⚠️ when the feature didn't work (e.g. the agent says it rendered a card and no card appears). That is ❌. If in doubt whether the main feature works, it is ❌.

## QA-RULES §8a. Log as little as possible: 3 levels
Every explained error costs the owner work (explaining it, keeping it known every day). Report only what a reader of the page would really be stopped by, and never miss a real blocker.

| Level | When | Status | Clip | FINDINGS.md |
|---|---|---|---|---|
| **1. Blocker** ❌ | The page's main feature does not work when you follow the page: crash / won't compile or start with no obvious fix, nothing renders, the agent never replies, an error on every run, wrong-framework code, a missing piece that needs guesswork (frontend, backend, graph) | ❌ + one short `Issue:` note | None | Dev blockers entry |
| **2. Minor** ✅ | A developer fixes it in seconds: missing import / `"use client"` / obvious helper, wrong `runtime-url`, `.env` not loaded, `temperature`, a missing install step | ✅ | Working clip (the obvious fix as a `CHANGED:` / `ADDED:` line) | One line under *Minor notes* |
| **3. Ignore** | Type or build-only errors, the Next.js "N Issues" badge, cosmetic gaps, wrong comments, harness-only trouble | Unchanged | Unchanged | One line at most |

- **A page that was ✅ and is now a level-1 blocker** → a *new break*: confirm it with the probe (two runs) and call it out in the summary to the owner.
- **A ❌ page that now works** (two passing probes) → ✅ ("now working").
- `⚠️` only when the main feature works and the defect is minor (§8).
- Anything that needs guesswork to fix stays level 1, even if a harness workaround exists.
- When unsure between levels 1 and 2, ask: would a reader following the page get stuck? Yes → 1. A minute of fixing → 2.

## QA-RULES §9. Scope: reachable pages only
We test as the human reviewer the company asked for: we were given the docs link for a framework and told to test it the way a reader uses it. Scope is what a person can reach by clicking through the docs, not every URL that exists.

| `reachable` (in `assignment.json`) | What it means | Tested? |
|---|---|---|
| `sidebar` | In the framework's sidebar section | **Yes, main focus.** Every one is tested; the working ones are filmed. |
| `in-content` | Not in the sidebar, but linked from the text of a reachable doc page (a "see X" link, a card on the quickstart) | **Yes, secondary.** Tested the same way. Note which page links to it. |
| `none` | Exists at a real URL, but nothing in the docs links to it: found only by guessing URLs, the `.md` export, `llms.txt`, a sitemap or automated crawling | **No.** Don't record it, don't log findings for it. |

- **Out of scope by the owner's decision, even when in the sidebar:** Intelligence pages (`intelligence/*`), Backend pages (`backend/*`) and Deploy pages (`deploy/*`, `deploy-*`). Don't add them to `assignment.json`, don't record them.
- **Backend = the sidebar's Backend section, not just the URL.** Any page under the **Backend** heading of the live docs sidebar (`doc-snapshot/sidebar-order.json`) is out of scope, even when its URL doesn't start with `backend/` (e.g. Inspector, VS Code Extension, Authentication). Mark it `excluded` in `assignment.json`: no CI recording, no findings.
- Doc changes and new package versions: DRIFT. CI holds pages whose doc changed and installs what a new reader gets today.
- Automated fetching (drift check, `.md` export) is an internal tool only. A page it discovers counts only once it is in the sidebar or linked from a reachable page's content.
- CI films only working (✅) `sidebar` + `in-content` pages that are not `excluded`, in parallel shards (the repo's `ci.shards` in `registry.json`), balanced by each page's recording time from the previous run (`page-durations.json`, kept in the Actions cache).
- Check by hand: new pages with no route or recorder entry, removed pages whose stale route still records a green clip, legacy code left beside new code, silent failures, React vs Vue/Angular divergence.

## QA-RULES §4. Ports
- **Never run a harness on 3000 or 8000**, even when the snippet hardcodes them. They stay free for other apps, and per-repo ports let all harnesses run side by side.
- Use the doc's own override when it has one (`AGENT_URL`, `PORT`, `--port`). Otherwise change the port and mark the line `HARNESS`.
- A port change is not a finding unless the doc gives no way to change it.

Ports per repo: [PORTS.md](PORTS.md), generated from `registry.json` (never edited by hand).

Each Vue repo runs its own backend; none depends on a React repo's servers at runtime.

## QA-RULES §10. Secrets
- Never print, log, paste or commit API keys, `.env` files or key files (`4-private/.env`, any `*.env` / `*.env.txt`).
- The repos are public. API keys never go in them.

## WORKFLOW permissions. Standing permissions
The tester may, without asking: write findings and set statuses (QA-RULES §6), run probes and local takes, and change anything under this workspace. **Creating a repo, pushing and dispatching CI need the owner's go-ahead for that repo first.** Once a repo is confirmed, its CI secrets are set with `python 4-private/set-secrets.py <repo>` (prints only ok/FAIL). Uploading clips is the owner's. Report what changed afterwards.

## WORKFLOW both. Rules that apply to both
- Never print or commit keys or `.env`. Never ports 3000/8000; port 8000 runs the owner's own app.
- Never hide or fix a doc defect (QA-RULES §1).
- Don't kill processes you didn't start. Someone who is denied a permission reports it to the owner; nobody does it for them.
