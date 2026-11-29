/**
 * The state of one take, in memory only: which segment it is in and what each check on the page saw.
 * The engine uses the checks to decide whether a take or a probe passed. Nothing is kept about what
 * happened when, and nothing is written to disk.
 *
 * Nothing here may change what the doc code does, retry anything, hide an error, or put anything on
 * screen: checks only read, and every function here swallows its own failures.
 */
import { type Locator, type Page } from 'playwright';

interface Mark { t: number; label: string; detail?: string }
interface Checkpoint { t: number; label: string; expect: string; observed: string | null; ok: boolean }

/** What a checkpoint probe may return: text seen (null = missing), or a plain yes/no. */
export type ProbeResult = string | null | boolean | undefined;

let t0 = 0;
let marks: Mark[] = [];
let checkpoints: Checkpoint[] = [];
let pending: Promise<unknown>[] = [];
let page: Page | undefined;
let detach: (() => void)[] = [];
let ended = 0;
/** Label of the latest segment mark ('doc', 'ide', 'demo', ...); '' before the first. */
let segment = '';

const MAX_TEXT = 2000;
const PROBE_TIMEOUT_MS = 3000;

const now = (): number => Math.round((Date.now() - t0) / 100) / 10;

/** Seconds since the take's video started (0 before a take). */
export function timelineSeconds(): number {
  return t0 ? (Date.now() - t0) / 1000 : 0;
}
const clip = (s: unknown): string => {
  const text = String(s ?? '');
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
};

/** Call when the recorded page is created (the video starts then). */
export function startTimeline(recordedPage?: Page): void {
  stopListening();
  t0 = Date.now();
  marks = [];
  checkpoints = [];
  pending = [];
  ended = 0;
  segment = '';
  page = recordedPage;
}


function stopListening(): void {
  for (const off of detach) {
    try {
      off();
    } catch {}
  }
  detach = [];
}

/** Record that a step starts now. Safe to call when no timeline is running. */
export function mark(label: string, detail?: string): void {
  if (!t0) return;
  const m: Mark = { t: now(), label, ...(detail ? { detail } : {}) };
  marks.push(m);
  if (SEGMENT_LABELS.has(label)) segment = label;
}

/** Marks that start a segment (an `added` / `evidence` mark stays inside its segment). */
const SEGMENT_LABELS = new Set(['doc', 'ide', 'terminal', 'demo', 'failure', 'end']);

/** The segment the take is in now: 'demo' from the demo mark (its `action` / `click` marks included) to the next segment. */
export function currentSegment(): string {
  return segment;
}






/** A short printable description of a locator for the log. */
export function describe(target: Locator | string): string {
  try {
    return typeof target === 'string' ? target : String(target);
  } catch {
    return '(locator)';
  }
}

/**
 * Record what the page shows against what the doc promises. `probe` only reads the page: return
 * the text seen (null when it is missing) or a boolean. `ok` is true for non-empty text or `true`,
 * unless `opts.ok` decides. Never throws, never retries, and is bounded, so it cannot change the
 * take. Logging only: the page's verdict is still whatever the handler reports through ctx.
 * Returns the promise so a caller *may* await it; handlers call it with `void` to keep their timing.
 */
export function checkpoint(
  label: string,
  expect: string,
  probe: () => Promise<ProbeResult> | ProbeResult,
  opts: { ok?: (observed: string | null) => boolean; t?: number } = {},
): Promise<void> {
  if (!t0) return Promise.resolve();
  const t = opts.t ?? now();
  const job = (async () => {
    let raw: ProbeResult = null;
    try {
      raw = await Promise.race([
        Promise.resolve().then(probe),
        new Promise<ProbeResult>((r) => setTimeout(() => r(null), PROBE_TIMEOUT_MS)),
      ]);
    } catch {
      raw = null;
    }
    let observed = typeof raw === 'boolean' ? String(raw) : raw == null || raw === '' ? null : clip(String(raw).trim()).slice(0, 500);
    // A surface that exists but shows nothing is not a rendered surface (the
    // count-based 'surface' probes passed on empty A2UI / generative-UI containers).
    let emptySurface = false;
    if (SURFACE_LABEL.test(label) && observed !== null && raw !== false && page && !page.isClosed()) {
      const content = await Promise.race([
        surfaceContent(page).catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), PROBE_TIMEOUT_MS)),
      ]);
      if (content && content.surfaces > 0 && content.withContent === 0) {
        emptySurface = true;
        observed = `${observed}; but none shows visible content (${content.surfaces} empty surface(s))`.slice(0, 500);
      }
    }
    let ok: boolean;
    try {
      ok = opts.ok ? opts.ok(observed) : typeof raw === 'boolean' ? raw : observed !== null;
    } catch {
      ok = false;
    }
    if (emptySurface) ok = false;
    const cp: Checkpoint = { t, label, expect, observed, ok };
    checkpoints.push(cp);
  })().catch(() => {});
  pending.push(job);
  return job;
}

/** Generative-UI surfaces as CopilotKit renders them (data attribute on React, class on A2UI). */
export const SURFACE_SELECTOR = '[data-generative-ui-surface], .a2ui-surface';
/** Checkpoint labels whose observation is checked for visible content (surface, surface#2, a2ui-surface ...). */
const SURFACE_LABEL = /(^|[-_])surface(s)?($|[-_#])/i;

/**
 * How many surfaces are on screen and how many of them show something: a visible box of real size
 * holding text, or a visible media / form / frame element (img, svg, canvas, iframe, video, input,
 * button, select, textarea) of real size. An empty container, or one whose content is all hidden or
 * zero-sized, does not count.
 */
export async function surfaceContent(
  target: Page,
  selector: string = SURFACE_SELECTOR,
): Promise<{ surfaces: number; withContent: number; text: string }> {
  // No named helpers inside the callback: tsx (esbuild keepNames) wraps them in __name(), which
  // does not exist in the page, and the evaluate throws.
  return target.evaluate((sel) => {
    const all = Array.from(document.querySelectorAll(sel));
    // Nested matches (a surface inside a surface) count once, as the outermost.
    const roots = all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
    let withContent = 0;
    const texts: string[] = [];
    for (const el of roots) {
      // [element, smallest area that counts]: the surface itself, then its media / form elements.
      const shown = [[el, 400] as [Element, number]]
        .concat(
          Array.from(el.querySelectorAll('img, svg, canvas, iframe, video, input, button, select, textarea')).map(
            (m) => [m, 100] as [Element, number],
          ),
        )
        .map(([e, minArea]) => {
          const r = e.getBoundingClientRect();
          const cs = getComputedStyle(e);
          return r.width * r.height >= minArea && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
        });
      if (!shown[0]) continue;
      const text = ((el as HTMLElement).innerText || '').trim();
      if (text.length > 0 || shown.slice(1).some((v) => v)) {
        withContent++;
        if (text) texts.push(text.slice(0, 120));
      }
    }
    return { surfaces: roots.length, withContent, text: texts.join(' | ') };
  }, selector);
}

/** Probe helper: the visible text of the first match, or null when nothing visible matches. */
export async function probeText(target: Locator): Promise<string | null> {
  const el = target.first();
  if (!(await el.isVisible().catch(() => false))) return null;
  const text = await el.innerText({ timeout: 1500 }).catch(() => null);
  return text?.trim() ? text.trim() : null;
}

/** Call just before the page closes: waits for outstanding checks, marks `end` and stops listening. */
export async function endTimeline(): Promise<void> {
  if (!t0 || ended) return;
  await Promise.race([Promise.allSettled(pending), new Promise((r) => setTimeout(r, 8000))]);
  mark('end');
  ended = now();
  stopListening();
}

/** Forget the take that just ended. */
export function resetTimeline(): void {
  stopListening();
  t0 = 0;
  page = undefined;
  marks = [];
  checkpoints = [];
  pending = [];
}

/** Marks emitted so far in this take (read-only view). */
export function timelineMarks(): readonly { t: number; label: string }[] {
  return marks;
}

/** Checkpoints recorded so far in this take (read-only view; settled ones only). */
export function timelineCheckpoints(): readonly Checkpoint[] {
  return checkpoints;
}

/** Seconds since the take started, on the timeline clock; 0 when no timeline is running. */
export function timelineNow(): number {
  return t0 ? now() : 0;
}

