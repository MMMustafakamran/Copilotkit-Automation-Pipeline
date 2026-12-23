# CI template

Each repo's `.github/workflows/daily.yml` is rendered from here by `registry.py` (run by `sync.sh`). The repo stays self-contained: the rendered file is committed in the repo, nothing is fetched at run time.

| File | What |
|---|---|
| `daily.web.yml.tmpl` | the workflow: plan → record / probe / smoke → report. `@@NAME@@` values come from the repo's `registry.json` entry (`ci`, `keys`, `ports`) |
| `setup.web.yml.part` | the setup steps the record, probe and smoke jobs share (lockfiles, node, uv, install, env files, start servers); included by `@@include setup@@` |
| `daily.react-native.yml.tmpl` | the React Native workflow: plan → build (APK) → record (emulator) → report; see *React Native* below |

Per repo, only these are written by hand: the `ci` block of its registry entry, `ci/write-env.sh` (the env files CI writes from secrets) and, only if the repo needs one, `ci/pre-start.sh` (runner prep before `start-all.sh`, e.g. a root-owned path the doc hardcodes; the workflow skips it when absent).

`ci` fields (registry.json):

| Field | Default | What |
|---|---|---|
| `template` | (required) | `web` → `daily.web.yml.tmpl`, `react-native` → `daily.react-native.yml.tmpl`; a template that doesn't exist = the workflow stays hand-written |
| `npm`, `uv` | (required) | app dirs (npm installs, lockfiles, node_modules cache, `versions.mjs --npm`) and uv dirs (`uv sync`, `versions.mjs --uv`) |
| `dotnet` | none | .NET project dirs: adds `actions/setup-dotnet` (`dotnetVersion`, default `10.0.x`) and a `dotnet restore` step per dir |
| `health` | (required) | `port/path` checks after `start-all.sh`; a frontend port (role `frontend…` or `ng serve`) that stays down fails the job |
| `shards` | 5 | default parallel record runners |
| `probeShards` | 5 | default `mode=probe` runners |
| `probeTimeout` | 60 | probe job timeout (minutes) |
| `syncNote` | `runner Python 3.13` | text in the `Sync <dir> (uv, …)` step name |
| `envScript` | `ci/write-env.sh` | the repo's env-file script |
| `secretsEnv` | every `keys` entry (with `geminiPool`: minus `GEMINI_POOL_KEYS`, `OPENAI_API_KEY`) | secrets exported to the record/probe jobs under their own name |
| `geminiPool` | false | the repo runs `tools/gemini_pool.py` (from `start-all.sh`): adds `GEMINI_POOL_KEYS` (pool keys, else `GEMINI_API_KEY`) and `GEMINI_POOL_OPENAI_KEY` (OpenAI fallback) to the job env |
| `env` | none | `{NAME: value}` extra literal job env (a value may be a `${{ }}` expression) |
| `appDir` | none | react-native only: the app the APK is built from (`<appDir>/android`, its lockfile and caches) |
| `filmBlockedInput` | false | keeps the `film_blocked` dispatch input (a no-op: every page is filmed even when the quickstart is blocked) so existing dispatch commands stay valid |

Template syntax: `@@NAME@@` values (one pass, values never rescanned; a line holding only a placeholder that renders empty is dropped), `@@include <part>@@`, `@@if <flag>@@` … `@@endif@@` on lines of their own.

Preview without writing: `python 2-shared/qa-kit/registry.py render <fw>/<ui>`.

## Status

- Both templates film only working pages: the plan job drops every page whose `assignment.json` status is not ✅ (`mode=probe` still covers every page). `scope` is `auto` (every working page when a CopilotKit version changed, else only those whose clip is missing or 4+ days old) or `all`.
- **Not run on GitHub from this workspace.** Before the first filming run of a repo, dispatch `mode=probe` once.
- `mode=smoke` (web template): starts everything and loads every page once (`tools/smoke.mts`, headless, nothing typed or sent, no model calls); `smoke-summary.md` in the `smoke-<date>` artifact. Used after a build, before the first recording run.

## React Native

`daily.react-native.yml.tmpl` (the template harness: `openai-agents-python/react-native`) keeps the web template's plan and report text where the logic is the same (versions, scope auto + stale ✅, drift, duration-balanced shards, merge, durations, `ci_post.py`), and adds what an emulator run needs:

- **plan:** `shards` is a string input: empty = the registry `shards`, or `ceil(pages/3)` when `pages` is set; a run with a `pages` list gets its own concurrency group. No `film_blocked`.
- **mode=probe:** `gh workflow run daily.yml -f mode=probe` probes **every** page (working or not, held pages too) on the emulator runners (`probe_shards`, default the registry `probeShards`), the harness's Android probe (`tools/probe-android.mts`, `--repeat 1 --retry-fail 1`, one page at a time on the job's emulator; same output shape as `probe.mts`), and the `probe-report` job writes `probe-summary.md` into the `probe-<date>` artifact. No clips. This is how a new React Native harness gets its statuses.
- **build:** a debug x86_64 APK from `<appDir>/android` with today's lockfiles (cached by the lockfile and android sources), uploaded as the `apk` artifact.
- **record:** servers start with `NO_EMU=1 start-all.sh` (the Metro port, the `ports` role naming Metro, must come up, the rest only warn), the repo's optional `tools/ci/patch-metro-worklets.sh` runs first, then KVM, a cached AVD snapshot, then `tools/ci/emulator-record.sh` inside `reactivecircus/android-emulator-runner` (it installs the APK, sets `adb reverse` to Metro and records, or probes when `MODE=probe`). Install and server steps are inline (not `setup.web.yml.part`). Node comes from `NODE_VERSION`, the API level from `ANDROID_API` in the template.
- Registry values used: `REPO`, `FOLDER`, `appDir`, `npm`, `uv`, `health`, `shards`, `probeShards`, the job env (`secretsEnv`, `geminiPool`, `env`), the Metro port; repo files: `ci/write-env.sh`, `ci/pre-start.sh` (optional), `tools/ci/emulator-record.sh`, `tools/ci/patch-metro-worklets.sh` (optional).
- The demo segment of a React Native clip is the emulator screen, shown in the recorder's browser by the harness's device mirror (`autorecorder/actions/android-mirror.ts`, started by `npm run record` itself; needs `adb`, and `ffmpeg` for smooth frames), and the app is driven over adb by `autorecorder/actions/android.actions.ts` with per-page prompts and steps from `tools/probe-prompts.json`. `tools/ci/emulator-record.sh` installs the APK, points it at Metro (`debug_http_host` = `10.0.2.2:<Metro port>`), warms the bundle (restarting Metro after repeated worklets SHA-1 failures), then records or probes. Copy these from the template harness.
