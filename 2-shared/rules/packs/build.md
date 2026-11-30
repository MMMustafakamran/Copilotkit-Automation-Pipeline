# Build pack: implementing doc pages, probing, writing findings

## AUTORECORDER §0. Probe first, film last
Two tools, two jobs:

| Tool | When | What it does |
|---|---|---|
| **probe** (`npx tsx ../.qa/tools/probe.mts <page-id>... [--all] [--prompt ".."] [--headed] [--video]`, run from `autorecorder/`) | Exploring a page, checking a finding, verifying a fix, anything where the result isn't known yet | Headless, parallel (3 at a time). Opens the demo route, types the prompt, waits for the reply to settle, saves `videos/probe/<page>/final.png`, a screenshot every 5 s and `result.json` (reply text, errors on screen, console errors, failed requests, timing). No doc tour, IDE or humanizing. ~20-60 s per page. |
| **record** (`npm run record -- <page-id>`) | Only for a page whose status is ✅ | The full humanized clip for delivery (AUTORECORDER §1-4). |

Never use a full humanized take to find out what a page does.

- Probe runs the page's own checks through the recorder's fast mode (same checkpoints as a take, no tour, no humanizing); `--repeat N` runs each page N times; `--retry-fail 1` gives a failing page one more run.
- A CI run with `mode=probe` (`--health --warm --repeat 1 --retry-fail 1`, `probe-summary.md` in the run) counts as probe evidence, same as a local probe.
- `mode=smoke` (web harnesses) starts everything and loads every page once, with no model calls (`smoke-summary.md` in the `smoke-<date>` artifact): run it after a build, before the first recording run.
- **React Native:** the browser probe does not apply: the harness has its own Android probe (`cd autorecorder && npm run probe -- <ids>`, `tools/probe-android.mts`), which runs the same steps as a take on the emulator, one page at a time, and writes the same `videos/probe/<page>/result.json` and `summary.json`. The full probe of a React Native harness is the CI run `gh workflow run daily.yml -f mode=probe` (every page, sharded across emulator jobs, `probe-summary.md` in the `probe-<date>` artifact); locally, probe only what you need to check the wiring.

## QA-RULES §2. HARNESS changes (the only allowed edits)
- Allowed only when needed to reach a page at all: ports, agent registration, missing helper files the doc never shows.
- Mark every such line or file with a comment saying what was changed and why. **Tags:** `ADDED:` for code the doc never gives that the page needs to run at all (a missing helper, file, agent or stand-in), `CHANGED:` for wiring (agent ids, ports, URLs, config). Comment forms `// ADDED:`, `# ADDED:`, `/* ADDED:`, `{/* ADDED:`, `<!-- ADDED:` (same for `CHANGED:`). Plain `HARNESS` means the same as `CHANGED:`.
- A harness workaround that makes a broken page work is evidence, not a fix: keep the verbatim version too, and the finding still stands.

## QA-RULES §5. FINDINGS.md
- Findings go in each repo's `FINDINGS.md`, never the README.
- Contents: **current open doc defects only.** No date sections, no resolved items, no harness notes.
- Header: one line on scope, then a `Stack:` line pinning installed vs declared versions (packages, Node/Python, OS) and the docs base URL + snapshot date.
- Numbers are stable IDs (`#N`, code cites `FINDINGS.md #N`). Never renumber; gaps are removed findings.
- Grouped by doc page (`### [Page title](doc url)`), three sections in this order:
  1. **Dev blockers**: errors that definitely show up with `npm run dev` / `ng serve` and normal use of the page (crash, thrown error, server won't start, install 404, feature does nothing). Quote the doc snippet (**Doc:**) and the exact error (**Error:** / **Result:**). Add **Confirmed by harness:** when a HARNESS change shows what was missing.
  2. **Minor notes**: one line each.
  3. **Build-only** (last): errors that appear only in `tsc` / `next build` / `vue-tsc` / `vite build`. Next dev never type-checks; `ng serve` does, so Angular TS errors are dev blockers.

## QA-RULES §6. Approval
- **No approval needed:** the tester writes findings and sets statuses directly, from probe evidence, then tells the owner what changed. The owner reviews afterwards and reverts what's wrong.
- Every finding still needs evidence (probe result, error text, frame) and follows QA-RULES §5 and §8a. When genuinely unsure between levels, pick by QA-RULES §8a and say so in the summary.
- CI never writes findings.

## QA-RULES §7. Temperature-only failures
When a page's published agent fails **only** because of a `temperature` value the model rejects (e.g. `temperature: 0` / `0.4` on `gpt-5-mini`):
- Record the clip **working** on a harness copy of the agent with `temperature` removed (`FIX` comment on that line).
- Status ✅, one line under *Minor notes* in `FINDINGS.md`.
- Any other defect on the page still follows QA-RULES §1 and §8.

## QA-RULES §8b. Quickstart blocks the whole framework
When a framework's quickstart is a **complete block** (level 1: no usable setup for that frontend, e.g. the Vue quickstart is the React landing page with no Vue steps):

- Set `"quickstartBlocked": "<one line: why the quickstart gives no working setup>"` at the top level of the repo's `assignment.json`.
- **The block is recorded once, on the quickstart page only.** Guide pages are not marked ❌ because of it: each page keeps its own status and findings, since a reader with an existing setup (or QA with a hand-built one) can still use it.
- Keep testing each page (and filming the working ones) on the harness-built setup (marked HARNESS): its own result stays in `status`, and its own findings stay in `FINDINGS.md`, so nothing is lost once the quickstart is fixed.
- Not for minor quickstart issues (level 2, e.g. a missing `.env` load): those leave the other pages alone.
- Which repos are blocked today: the `Blocked` column of the generated `REPOS.md` (read from each `assignment.json`).

## QA-RULES §9a. Threads pages need a valid Intelligence key
- Pages that use threads (threads drawer, headless threads, thread lists, anything the doc says is served by CopilotKit Intelligence) must run with a **valid** `CPK_INTELLIGENCE_API_KEY` (from `4-private/.env` locally, a GitHub secret in CI, set with `4-private/set-secrets.py`). Wire it in as the doc says; if the doc doesn't say where, add it as a `HARNESS` line.
- A missing, empty or invalid key is **harness trouble, never a finding**: don't mark the page ❌ or ⚠️, don't write a finding, don't film it. Keep the page's previous status, note `blocked: no Intelligence key` in the run summary, and tell the owner.
- Before calling a threads page failing, check the key was set and accepted (no 401/403 on the Intelligence requests in the probe's `result.json`). Only a failure with a valid key counts.
- The key's value is a secret (QA-RULES §10): never print, log or commit it.
