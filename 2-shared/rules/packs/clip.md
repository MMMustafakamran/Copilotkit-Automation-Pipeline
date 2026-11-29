# Clip pack: how the recorder films a working page

Applies to every repo's `autorecorder/` (`cli.ts` → `core/engine.ts` → `actions/*.ts`; config in `config/{pages,project,selectors}.config.ts`; output in `videos/`). Commands per repo: `npm run record[:all|:list|:doctor]`.

Only working pages (status ✅ in `assignment.json`) are filmed. A page that is ❌, ⚠️ or N/A is still built, probed and logged in `FINDINGS.md`; it gets no clip. `core/working.ts` makes the selection, locally and in CI.

## AUTORECORDER §1. Clips must look hand-recorded
- Scroll with the real mouse wheel. Move the cursor with the human glide helpers.
- **Never inject anything onto the page:** no boxes, outlines, captions, labels or arrows.
- Chat prompts in the demo are typed at a human pace.
- **React Native emulator:** the demo segment is the emulator screen, shown in the recorder's browser by the harness's device mirror (`actions/android-mirror.ts`, started by `npm run record`); every tap is the cursor gliding to that spot on the screen, then `adb shell input tap`. The chat prompt is pasted in one go (one adb `input text`, via `pastePrompt()` in `actions/android.actions.ts`). `ANDROID_TYPE=human` switches to per-character pacing.

## AUTORECORDER §3. What a clip shows
Three segments, in this order, and the clip ends after the demo:

1. **Doc:** the docs page under test, wheel-scrolled, the right framework selected. The page's code block is drag-selected once, the way a reader would.
2. **IDE:** VS Code with the doc's code from this repo, scrolled through; the snippet is drag-selected. `VERSIONS.md` is appended as the last tab (scrolled about 3 s, never selected), so every clip shows which versions it ran on.
3. **Demo:** the app on localhost; the feature is used and the result is visible.

- Wiring the tester had to change or add is marked in the code with `CHANGED:` / `ADDED:` comments (QA-RULES §2). The viewer reads them while the code scrolls by; nothing is highlighted for it.
- Temperature-only pages (QA-RULES §7) are plain working clips.

### A take that fails
A working page whose take fails is **not delivered**. Nothing is added to the clip to explain the failure. The recorder writes `videos/logs/<page-id>.error.log` (the diagnosed error, the browser console, this take's slice of the server logs). Then:

- A glitch or harness trouble (server down, wrong port, prompt never sent, a step that misfired) → fix it and refilm.
- The page really stopped working → probe it (2 runs). Both fail → status ❌ (or ⚠️ per QA-RULES §8), a `FINDINGS.md` entry, the clip and its link are removed from the page.

## AUTORECORDER §4. How a take passes or fails
- The recorder decides only whether a take **ran**: the prompt was sent, a reply arrived, the page action finished without `ctx.fail`, and the app threw no breaking error. That result goes to `videos/RECORD_RESULTS.json` (and the error text to `videos/logs/<page-id>.error.log` when it failed).
- **Run end from the network:** `core/run-watch.ts` reads the run POST's stream (AG-UI `RUN_FINISHED` / `RUN_ERROR`, or the response ending). The reply wait gives up once the run has ended and the screen stayed still for `runQuietMs` (default 8 s, 3 s after an error). Page actions race their own element waits with `waitForUiOrRunEnd(page, target, { timeoutMs })`. No browser network (React Native emulator): no-op.
- **Expected UI:** a page may set `expectUi` (`expectUiFor('interrupt')` or its own `{name, selector?, text?, role?, changed?}` list): checked when the reply finishes and when the page action ends. The probe reports each one in its `result.json`.
- A take that ran is still only a candidate: whether the clip really shows the page working is decided by the person who watches it (CORE).
- The recorder saves the video and nothing else about a clip: no per-clip log, no screenshots.

Each repo stands alone: shared recorder code is vendored into it (no `file:` deps, no sibling-folder imports). Master core: `qa-kit/recorder/core/` (`2-shared/qa-kit/sync.sh` writes it to each repo's `autorecorder/core/`, guarded by `CORE_MANIFEST.json`).
