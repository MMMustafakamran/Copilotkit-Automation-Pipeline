import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { executePageAction } from '../actions';
import { spawnSync } from 'node:child_process';
import { endTimeline, mark, resetTimeline, startTimeline, timelineCheckpoints } from './timeline';
import { checkExpectUi, setExpectUi, watchExpectedUi } from './expect-ui';
import { diagnoseError } from './diagnostics';
import { PROJECT } from '../config/project.config';
import { SELECTORS } from '../config/selectors.config';
import { castDuration, compressCast, writeCast, type Cast } from './cli/cast';
import {
  ServiceStartError,
  startService,
  type RunningService,
} from './cli/service';
import { generateTerminalHtml } from './cli/terminal';
import { breakingErrors, captureConsole, type ConsoleEntry } from './console-capture';
import {
  buildFailureEvidence,
  snapshotLogOffsets,
  writeFailureLog,
  type LogSource,
} from './failure-evidence';
import { encodeClipH264, h264Enabled, trimClipHead } from './trim-head';
import { generateIdeHtml, type IdeTabConfig } from './ide/generator';
import { setFast } from './fast';
import { pageStatuses } from './working';
import { runState, startRunWatch } from './run-watch';
import { firstCursorMoveS, getGlobalCursorPos, humanClick, humanGlide, humanScrollDown, resetIdle, restCursorSomewhere, sleep, smoothWheelBurst } from './overlays/cursor';
import { between, jitter, pause, seedTake } from './overlays/human';
import { carryCursorToNextPage, clickTaskbarApp, ensureOverlays, IDE_ROUTE_PATH, installOverlayInitScript, TERMINAL_ROUTE_PATH } from './overlays/taskbar';
import { timeoutsFor } from './timeouts';
import { type ActionContext, type PageRecordConfig, type RecorderTimeouts } from './types';

/**
 * Smoothly and visibly scrolls the simulated VS Code .code-viewport down to the target startLine.
 *
 * `viewIdx` targets one specific tab's viewport by id. A selector list such as
 * `.editor-body-view:not([style*="display: none"]) .code-viewport, .code-viewport`
 * does NOT work here: querySelector resolves a selector list in document order,
 * not list order, so it returns tab 0's (hidden) viewport whenever a later tab
 * is active -- which silently scrolled the wrong pane on every extra tab.
 */
async function humanScrollCodeViewport(
  page: Page,
  startLine: number,
  viewIdx: number,
): Promise<void> {
  if (startLine <= 14) {
    await sleep(150);
    return;
  }

  // Calculate target scrollTop: each line is 22px in height
  // Center the highlighted range in the editor pane
  const targetScrollTop = Math.max(0, (startLine - 8) * 22);

  await page.evaluate(async ({ targetY, idx }) => {
    const viewport = document.querySelector(
      `#ide-view-${idx} .code-viewport`,
    ) as HTMLElement | null;
    if (!viewport) return;

    const startY = viewport.scrollTop;
    const distance = targetY - startY;
    if (Math.abs(distance) < 15) return;

    const steps = 16; // ~0.3 s ease
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      // Smooth cubic ease-in-out
      const progress =
        t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      viewport.scrollTop = startY + distance * progress;
      await new Promise((r) => setTimeout(r, 20));
    }
  }, { targetY: targetScrollTop, idx: viewIdx });

  await sleep(200);
}

/** Current scroll offset of the doc page's scroller (or the window). */
async function waitForDocSettled(page: Page, timeoutMs: number): Promise<boolean> {
  return page
    .evaluate(async (timeout) => {
      // (No named inner functions here: tsx adds a __name helper the page doesn't have.)
      const sel = 'main, article, #fd-spacious-layout, #nd-docs-layout';
      const started = Date.now();
      let last = -1, stableSince = Date.now();
      while (Date.now() - started < timeout) {
        await new Promise((r) => setTimeout(r, 200));
        let now = document.documentElement.scrollHeight;
        for (const e of Array.from(document.querySelectorAll(sel))) now = Math.max(now, (e as HTMLElement).scrollHeight);
        if (now !== last) { last = now; stableSince = Date.now(); }
        else if (Date.now() - stableSince >= 1000 && document.readyState !== 'loading') return true;
      }
      return false;
    }, timeoutMs)
    .catch(() => false);
}

async function docScrollTop(page: Page): Promise<number> {
  return page
    .evaluate(() => {
      const el = (window as any).__autorecordScroller as HTMLElement | null;
      return el ? el.scrollTop : window.scrollY;
    })
    .catch(() => 0);
}

/**
 * Scrolls the doc page back up so its first real code block sits in the upper
 * half of the viewport, and returns that block's on-screen box. Uses the same
 * scroller `humanScrollDown` resolved, smoothly, so it reads as the reader
 * going back for the code. Null when the page has no code block.
 */
async function scrollDocCodeBlockIntoView(
  page: Page,
): Promise<{ x: number; y: number; width: number; height: number } | null> {
  const found = await page
    .evaluate((sel) => {
      const scroller = ((window as any).__autorecordScroller as HTMLElement | null) ?? null;
      const pres = Array.from(document.querySelectorAll(sel)).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 60 && r.width > 200;
      });
      const pre = pres[0] as HTMLElement | undefined;
      if (!pre) return false;
      const r = pre.getBoundingClientRect();
      const wanted = 160; // where the block's top should land
      if (scroller) scroller.scrollTo({ top: scroller.scrollTop + r.top - wanted, behavior: 'smooth' });
      else window.scrollTo({ top: window.scrollY + r.top - wanted, behavior: 'smooth' });
      (window as any).__autorecordDocCode = pre;
      return true;
    }, SELECTORS.docCodeBlock)
    .catch(() => false);
  if (!found) return null;
  await sleep(900);
  return page
    .evaluate(() => {
      const pre = (window as any).__autorecordDocCode as HTMLElement | null;
      if (!pre) return null;
      const r = pre.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    })
    .catch(() => null);
}

/**
 * Puts the doc page's code tabs on `label` (e.g. "Angular") the way a reader does: scroll to the
 * first tab group that has that tab, glide to it and click it. Nothing when it is already selected
 * or the page has no such tab. Returns what happened, for the log.
 */
async function selectDocTab(page: Page, label: string): Promise<'selected' | 'already' | 'missing' | 'failed'> {
  const found = await page
    .evaluate((want) => {
      const tabs = Array.from(document.querySelectorAll('[role="tab"]')) as HTMLElement[];
      const tab = tabs.find((t) => (t.textContent ?? '').trim() === want && t.getBoundingClientRect().width > 0);
      if (!tab) return 'missing';
      if (tab.getAttribute('aria-selected') === 'true') return 'already';
      const scroller = ((window as any).__autorecordScroller as HTMLElement | null) ?? null;
      const r = tab.getBoundingClientRect();
      const wanted = 320; // where the tab row should land
      if (r.top < 120 || r.bottom > window.innerHeight - 120) {
        if (scroller) scroller.scrollTo({ top: scroller.scrollTop + r.top - wanted, behavior: 'smooth' });
        else window.scrollTo({ top: window.scrollY + r.top - wanted, behavior: 'smooth' });
      }
      (window as any).__autorecordDocTab = tab;
      return 'scroll';
    }, label)
    .catch(() => 'failed' as const);
  if (found !== 'scroll') return found as 'already' | 'missing' | 'failed';
  await sleep(900);
  const box = await page
    .evaluate(() => {
      const tab = (window as any).__autorecordDocTab as HTMLElement | null;
      if (!tab) return null;
      const r = tab.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    })
    .catch(() => null);
  if (!box) return 'failed';
  await humanGlide(page, box.x + box.width / 2 + between(-4, 4), box.y + box.height / 2, 20);
  await humanClick(page);
  const on = await page
    .waitForFunction(
      () => ((window as any).__autorecordDocTab as HTMLElement | null)?.getAttribute('aria-selected') === 'true',
      undefined,
      { timeout: 3000 },
    )
    .then(() => true)
    .catch(() => false);
  await pause(500);
  return on ? 'selected' : 'failed';
}

/**
 * Selects a doc-page code block the way a reader does: press at its first
 * line, drag to its last. The selection is the browser's own -- extended with
 * `caretRangeFromPoint` under the cursor on every step -- so it paints exactly
 * as a real drag would on that site. A page that refuses selection (user-select:
 * none) gets the other gesture a reader makes: the cursor circling the block.
 * Either way about a second.
 */
async function dragSelectDocCode(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
): Promise<void> {
  const pad = 12;
  const x0 = box.x + pad + 2;
  const y0 = box.y + 10;
  const y1 = Math.min(box.y + box.height - pad - 4, 1010);
  const x1 = box.x + Math.min(box.width - pad, pad + 460);
  await humanGlide(page, x0, y0, 18);
  await sleep(between(60, 140));
  await page.evaluate(`(function(){var c=document.getElementById('playwright-virtual-mouse');if(c)c.style.transform='translate(-4px, -2px) scale(0.9)';})()`).catch(() => {});

  // Doc-snippet highlight drag: ~0.45 s.
  const steps = 16;
  const stepMs = Math.min(35, Math.max(15, 450 / steps));
  let selecting = true;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t + between(-3, 3);
    const y = y0 + (y1 - y0) * t;
    const selected = (await page
      .evaluate(
        ({ sx, sy, x, y }) => {
          const c = document.getElementById('playwright-virtual-mouse');
          if (c) {
            c.style.left = x.toFixed(1) + 'px';
            c.style.top = y.toFixed(1) + 'px';
          }
          const pre = (window as any).__autorecordDocCode as HTMLElement | null;
          const sel = window.getSelection();
          const from = (document as any).caretRangeFromPoint?.(sx, sy) as Range | null;
          const to = (document as any).caretRangeFromPoint?.(x, y) as Range | null;
          if (!pre || !sel || !from || !to || !pre.contains(to.startContainer)) return sel ? sel.toString().length : 0;
          const range = document.createRange();
          range.setStart(from.startContainer, from.startOffset);
          range.setEnd(to.startContainer, to.startOffset);
          sel.removeAllRanges();
          sel.addRange(range);
          return sel.toString().length;
        },
        { sx: x0, sy: y0, x, y },
      )
      .catch(() => 0)) as number;
    if (i === 4 && selected === 0) {
      selecting = false;
      break;
    }
    await sleep(jitter(stepMs, 0.35));
  }
  await sleep(between(50, 110));
  await page.evaluate(`(function(){var c=document.getElementById('playwright-virtual-mouse');if(c)c.style.transform='translate(-4px, -2px) scale(1)';})()`).catch(() => {});

  if (!selecting) {
    // Nothing selectable here: circle the block twice instead, loosely.
    const cx = box.x + Math.min(box.width / 2, 320);
    const cy = box.y + box.height / 2;
    const rx = Math.min(box.width / 2 - 10, 300);
    const ry = Math.min(box.height / 2 + 6, 120);
    for (let k = 0; k < 2; k++) {
      for (let a = 0; a <= 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        await humanGlide(page, cx + rx * Math.cos(ang) + between(-6, 6), cy + ry * Math.sin(ang) + between(-4, 4), 6);
      }
    }
  }
}

/**
 * A short fade as a simulated window comes up.
 *
 * The IDE and the terminal appeared in a
 * single frame, which is how a navigation looks and not how an app switch
 * does. 180ms is under a real window animation and over one frame.
 */
function withWindowFade(html: string): string {
  const style =
    '<style>@keyframes __arWinIn{from{opacity:0;transform:scale(.992)}to{opacity:1;transform:none}}' +
    'body{animation:__arWinIn .18s ease-out both}</style>';
  return html.includes('</head>') ? html.replace('</head>', `${style}</head>`) : style + html;
}

/**
 * Virtual path the simulated IDE is served from, on the frontend's own origin.
 * Intercepted by Playwright and fulfilled from memory -- it never reaches Next.js.
 */
// IDE_ROUTE_PATH: imported from overlays/taskbar (the first-frame overlay script reads it too).

/** Same trick for the terminal window: served from memory, never from Next.js. */
// TERMINAL_ROUTE_PATH: imported from overlays/taskbar.

/** One terminal segment of a CLI video. */
export interface CliRecordSegment {
  /** The captured session to replay. Compress it before passing it in. */
  cast: Cast;
  /** Terminal title-bar text. Defaults to the cast's own title. */
  title?: string;
}

/** What `recordCliFlow` needs: captured sessions and where they came from. */
export interface CliRecordRequest {
  /** Flow id, for logs. */
  id: string;
  /** Human title, for logs. */
  name: string;
  /** Video filename stem, without extension. */
  filename: string;
  /**
   * Sessions to replay, in order, in one terminal window.
   *
   * More than one so a single video can carry a whole set — four package
   * managers installing the same project belong in one clip, not four, because
   * the point of the matrix is the comparison between them.
   */
  segments: CliRecordSegment[];
  /** Doc page to open before the terminal, when the flow names one. */
  docUrl?: string;

  /**
   * Folder under `videos/` to write into.
   *
   * CLI clips keep to their own: they are a different kind of artifact from the
   * per-doc-page recordings, and mixing them makes the directory useless for
   * finding either.
   */
  subdir?: string;

  /**
   * Source files shown in the simulated IDE before the terminal.
   *
   * For a finding, this is where "installed versus declared" lives — the
   * resolved versions next to the manifest that declared them, and the line
   * that actually breaks. A terminal error on its own says something failed;
   * these say what it was running against.
   */
  ideTabs?: IdeTabConfig[];

  /** Seconds to dwell on each IDE tab. */
  ideDwellMs?: number;

}

/**
 * The saved video's real length (ffprobe), so no mark lands past its end; undefined when ffprobe is
 * missing or the container has no duration. Best effort, bounded.
 */
function videoDurationS(file: string): number | undefined {
  try {
    const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
      encoding: 'utf-8',
      timeout: 15000,
    });
    const d = Number.parseFloat(String(r.stdout ?? '').trim());
    return Number.isFinite(d) && d > 0 ? d : undefined;
  } catch {
    return undefined;
  }
}

/** Thrown to leave a docOnly take early; not an error. */
class DocOnlyDone extends Error {}

/** Result of one page recording, with hard failures separated from cosmetic notes. */
export interface RecordResult {
  success: boolean;
  filename: string;
  error?: string;
  warnings: string[];
  /** Browser console errors seen during the take, deduplicated. */
  consoleErrors?: string[];
}

/** One checkpoint as the probe reports it. */
export interface ProbeCheck {
  label: string;
  expect: string;
  observed: string | null;
  ok: boolean;
}

/** What a fast (probe) run of one page found; written to videos/probe/<id>/result.json. */
export interface ProbeOutcome {
  id: string;
  ok: boolean;
  secs: number;
  checks: ProbeCheck[];
  reply: string;
  errorsOnScreen: string[];
  consoleErrors: string[];
  failedRequests: string[];
  /** Why the run failed: action fail(), a thrown step, an app error or a failed checkpoint. */
  error?: string;
  warnings: string[];
  /** The run stopped at the first failed checkpoint instead of finishing the action. */
  endedEarly?: boolean;
  /** Agent runs seen on the network (core/run-watch.ts): count, still active, last error. */
  run?: { seen: boolean; active: boolean; lastError?: string };
  ui?: Record<string, unknown>[];
  /** Steps, missed steps and clicks ({t, kind, label | target}). */
  steps?: Record<string, unknown>[];
}

export interface EngineOptions {
  /** Probe mode: demo step only, no video, no human pacing (see probePage). */
  fast?: boolean;
  /** Fast mode only: show the browser (takes are always headed). */
  headed?: boolean;
  /** Fast mode only: cap on the page action in seconds (default 300). */
  actionCapS?: number;
}

const PROBE_ERROR_TEXT = /error|failed|unable to|not found|exception|cannot|could not|invalid input/i;
const PROBE_NOISE = /analytics|posthog|segment|sentry|favicon/i;

/**
 * One line per distinct console error, for the result and the summary.
 *
 * A React error boundary logs the same failure a dozen times over; twelve
 * copies in the summary read as noise rather than as the finding.
 */
function distinctErrors(entries: ConsoleEntry[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of entries) {
    if (e.level !== 'error' || seen.has(e.text)) continue;
    seen.add(e.text);
    out.push(e.source ? `${e.text} (${e.source})` : e.text);
  }
  return out;
}

/**
 * close Next.js's dev "N Issues" pill with its own
 * close button, the way a person would, when it is already up as the demo loads.
 * CopilotKitProvider's Date.now() puts it on every page (a minor note), working ones too. Pages
 * without Next (Vite) have no pill: nothing happens. Real crashes still show the error overlay.
 */
async function dismissNextIssues(page: Page): Promise<void> {
  const btn = page.locator('nextjs-portal [data-issues-collapse]').first();
  if (!(await btn.isVisible().catch(() => false))) {
    await sleep(800); // the pill animates in just after hydration
    if (!(await btn.isVisible().catch(() => false))) return;
  }
  // The pill slides up into place: a box read mid-animation sits ~45 px low, and the click then
  // lands on the taskbar below it. Wait until two reads agree, and re-aim if it moved during the glide.
  const settled = async () => {
    let prev = await btn.boundingBox().catch(() => null);
    for (let i = 0; i < 12 && prev; i++) {
      await sleep(250);
      const cur = await btn.boundingBox().catch(() => null);
      if (cur && Math.abs(cur.x - prev.x) < 1 && Math.abs(cur.y - prev.y) < 1) return cur;
      prev = cur;
    }
    return prev;
  };
  let box = await settled();
  if (!box) return;
  await humanGlide(page, box.x + box.width / 2, box.y + box.height / 2);
  const again = await settled();
  if (!again) return;
  if (Math.abs(again.y - box.y) > 2 || Math.abs(again.x - box.x) > 2) {
    box = again;
    await humanGlide(page, box.x + box.width / 2, box.y + box.height / 2);
  }
  await humanClick(page);
  await sleep(between(250, 500));
}

/**
 * Colour scheme the app under test is filmed in. The stage is dark (`colorScheme: 'dark'`,
 * `--force-dark-mode`) for the docs site and the simulated windows, but a demo app that follows
 * `prefers-color-scheme` then turns its page background near-black: create-next-app's globals.css
 * sets `--background: #0a0a0a` in dark mode while CopilotChat stays light and only as tall as its
 * content. The clip showed a white strip at the top and ~80% black below for the whole demo
 * (Components and generative-UI pages on several frameworks). It
 * looked like a partial paint but was the app's own dark-mode page under a light chat.
 * A reader opening the app with default OS settings sees it light, and `probe` (no colorScheme)
 * already sees it light, so the demo origin is filmed light. `QA_DEMO_COLOR_SCHEME=dark|light|keep`
 * overrides (keep = leave the stage scheme alone).
 */
const DEMO_COLOR_SCHEME = ((): 'light' | 'dark' | 'keep' => {
  const v = (process.env.QA_DEMO_COLOR_SCHEME ?? 'light').toLowerCase();
  return v === 'dark' || v === 'keep' ? v : 'light';
})();

/**
 * Switches the emulated colour scheme as the main frame navigates: the demo origin gets
 * DEMO_COLOR_SCHEME, everything else (docs site, the simulated IDE / terminal routes served on the
 * demo origin) gets the stage's dark. Set on the navigation *request*, before the new document
 * paints, so no frame is drawn in the wrong scheme.
 */
function followDemoColorScheme(page: Page, demoUrl: string): void {
  if (DEMO_COLOR_SCHEME === 'keep') return;
  let origin = '';
  try {
    origin = new URL(demoUrl).origin;
  } catch {
    return;
  }
  let current: 'light' | 'dark' = 'dark';
  const schemeFor = (url: string): 'light' | 'dark' | null => {
    try {
      const u = new URL(url);
      if (u.protocol === 'about:' || u.protocol === 'data:') return null;
      return u.origin === origin && !u.pathname.startsWith('/__autorecord') ? (DEMO_COLOR_SCHEME as 'light' | 'dark') : 'dark';
    } catch {
      return null;
    }
  };
  const apply = async (url: string): Promise<void> => {
    const want = schemeFor(url);
    if (!want || want === current || page.isClosed()) return;
    current = want;
    await page.emulateMedia({ colorScheme: want }).catch(() => {});
  };
  page.on('request', (req) => {
    if (!req.isNavigationRequest() || req.frame() !== page.mainFrame()) return;
    void apply(req.url());
  });
}

export class RecordingEngine {
  private readonly videosDir: string;
  private readonly rootDir: string;
  private readonly tempVideoDir: string;
  /**
   * One Chromium for the whole run. Every take used to launch and tear down
   * its own browser, which cost about five seconds per page off camera; the
   * context (and with it the video) is still fresh per take, so the clips are
   * unchanged. `shutdown()` closes it once the suite is done.
   */
  private browser?: Browser;
  /** A page with `fakeMicWav` gets its own Chromium (fake mic flags); closed after that take. */
  private micBrowser?: Browser;

  private readonly opts: EngineOptions;

  constructor(rootDir: string, opts: EngineOptions = {}) {
    this.rootDir = rootDir;
    this.opts = opts;
    if (opts.fast) setFast(true);
    this.videosDir = join(rootDir, 'autorecorder', 'videos');
    this.tempVideoDir = join(this.videosDir, '.temp_chunks');
    if (!existsSync(this.videosDir)) {
      mkdirSync(this.videosDir, { recursive: true });
    }
    if (!existsSync(this.tempVideoDir)) {
      mkdirSync(this.tempVideoDir, { recursive: true });
    }
  }

  /** Chromium launch args + context permissions that feed `fakeMicWav` as the microphone. */
  private micSetup(fakeMicWav?: string): { args: string[]; permissions: string[] } {
    if (!fakeMicWav) return { args: [], permissions: [] };
    const wav = isAbsolute(fakeMicWav) ? fakeMicWav : join(this.rootDir, 'autorecorder', fakeMicWav);
    if (!existsSync(wav)) throw new Error(`fakeMicWav not found: ${wav}`);
    return {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${wav.split('\\').join('/')}`,
      ],
      permissions: ['microphone'],
    };
  }

  /** The shared browser, or a dedicated fake-mic one for a `fakeMicWav` page. */
  private async browserFor(launchArgs: string[], headless: boolean, fakeMicWav?: string): Promise<Browser> {
    await this.closeMicBrowser();
    if (fakeMicWav) {
      this.micBrowser = await chromium.launch({ headless, args: [...launchArgs, ...this.micSetup(fakeMicWav).args] });
      return this.micBrowser;
    }
    if (!this.browser || !this.browser.isConnected()) {
      this.browser = await chromium.launch({ headless, args: launchArgs });
    }
    return this.browser;
  }

  private async closeMicBrowser(): Promise<void> {
    const b = this.micBrowser;
    this.micBrowser = undefined;
    if (b) await b.close().catch(() => {});
  }

  /**
   * Launches the browser and opens a video-recording page.
   *
   * Shared by page recordings and CLI recordings so both produce video with
   * identical launch flags, viewport and colour scheme — a terminal clip that
   * differed in any of those would cut against the rest of the suite.
   */
  private async openStage(warmUrl?: string, docStorage?: Record<string, string>, fakeMicWav?: string): Promise<{
    browser: Browser;
    context: BrowserContext;
    page: Page;
  }> {
    const browser = await this.browserFor(
      ['--start-maximized', '--force-dark-mode', '--background-color=#1e1e1e'],
      false,
      fakeMicWav,
    );

    const context = await browser.newContext({
      ...(fakeMicWav ? { permissions: this.micSetup(fakeMicWav).permissions } : {}),
      viewport: { width: 1920, height: 1080 },
      colorScheme: 'dark',
      recordVideo: {
        dir: this.tempVideoDir,
        size: { width: 1920, height: 1080 },
      },
    });

    // Taskbar and cursor on the first frame of every navigation (no pop-in after load).
    await installOverlayInitScript(context);

    // A page's `docStorage` (e.g. the docs site's persisted framework tab) is in place before the
    // first script of every page runs, warm-up included.
    if (docStorage && Object.keys(docStorage).length) {
      await context.addInitScript((entries: Record<string, string>) => {
        try {
          for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
        } catch {}
      }, docStorage);
    }

    // Playwright starts recording the moment a page is created, so however long
    // the first navigation takes is dead footage at the head of every video.
    // Warming the doc URL in a throwaway page of the same context primes DNS,
    // TLS and the HTTP cache, which measured 1717ms -> 843ms on the real page.
    if (warmUrl) {
      const warmup = await context.newPage();
      await warmup
        .goto(warmUrl, { waitUntil: 'domcontentloaded', timeout: 20000 })
        .catch(() => {});
      const warmupVideo = warmup.video();
      await warmup.close().catch(() => {});
      await warmupVideo?.delete().catch(() => {});
    }

    const page = await context.newPage();
    startTimeline(page); // the video starts with this page

    // about:blank computes to rgba(0,0,0,0) and paints pure black regardless of
    // --background-color, so the residual lead-in reads as a black screen.
    // Paint it VS Code grey instead, so the head of the video looks deliberate.
    await page
      .evaluate(() => {
        document.documentElement.style.background = '#1e1e1e';
        if (document.body) document.body.style.background = '#1e1e1e';
      })
      .catch(() => {});

    return { browser, context, page };
  }

  /**
   * Saves the recorded video and tears the browser down.
   *
   * Returns the filename actually written, which is what the summary reports.
   */
  private async closeStage(
    browser: Browser,
    context: BrowserContext,
    page: Page,
    baseFilename: string,
    announceSuccess: boolean,
    subdir?: string,
  ): Promise<string> {
    const video = page.video();
    // Last frame and outstanding probes while the page can still answer them. Logging only.
    await endTimeline().catch(() => {});
    await page.close().catch(() => {});
    await context.close().catch(() => {});

    let savedFilename = '';
    if (video) {
      savedFilename = `${baseFilename}.webm`;
      // CLI recordings land in their own folder: they are a different kind of
      // artifact from the per-doc-page clips, and mixing them makes a directory
      // listing useless for finding either.
      const targetDir = subdir ? join(this.videosDir, subdir) : this.videosDir;
      mkdirSync(targetDir, { recursive: true });
      const finalWebm = join(targetDir, savedFilename);
      try {
        if (existsSync(finalWebm)) unlinkSync(finalWebm);
        await video.saveAs(finalWebm);
        resetTimeline();
        // Cut the still doc page at the head (starts ~1 s before the first cursor move).
        let finalClip = finalWebm;
        if (h264Enabled()) {
          finalClip = encodeClipH264(finalWebm, firstCursorMoveS());
          savedFilename = basename(finalClip);
        } else {
          trimClipHead(finalWebm, firstCursorMoveS());
        }
        await video.delete().catch(() => {});
        if (announceSuccess) {
          console.log(`\n🎥 [RECORDING SUCCESSFUL]: ${finalClip}\n`);
        }
      } catch (err) {
        console.warn(`Video save note: ${err}`);
      }
    }

    // The browser stays up for the next take; see `shutdown()`.
    void browser;

    // Playwright's raw chunk lands here before saveAs moves it out. Nothing
    // should survive the run; left alone it accumulated one stray .webm per
    // recording, gitignored and invisible.
    try {
      rmSync(this.tempVideoDir, { recursive: true, force: true });
    } catch {}

    return savedFilename;
  }

  /**
   * Selects lines `from..to` of IDE view `idx` the way a person does: cursor
   * to the start of the first line, press, drag down the lines, release. The
   * highlight follows the cursor line by line (window.selectIdeLines in the
   * IDE template). Returns the milliseconds it took, so the caller can take
   * them out of the dwell that follows. Falls back to painting the range at
   * once if the lines cannot be found, so a take never loses its highlight.
   */
  private async dragSelectSnippet(page: Page, idx: number, from: number, to: number): Promise<number> {
    const started = Date.now();
    const rowBox = async (n: number) => {
      const row = page.locator(`#ide-view-${idx} .code-line[data-line="${n}"] .line-content`);
      return (await row.isVisible({ timeout: 1500 }).catch(() => false)) ? row.boundingBox() : null;
    };
    const first = await rowBox(from);
    const lastVisible = await rowBox(to);
    const paint = (upTo: number) =>
      page.evaluate(`window.selectIdeLines && window.selectIdeLines(${idx}, ${from}, ${upTo})`).catch(() => {});

    if (!first) {
      await paint(to);
      await humanGlide(page, 520, 360, 18);
      return Date.now() - started;
    }

    // Press a few px before the first glyph of the first line.
    await humanGlide(page, first.x - (2 + between(0, 4)), first.y + first.height / 2);
    await sleep(between(60, 140));
    await page.evaluate(`(function(){var c=document.getElementById('playwright-virtual-mouse');if(c)c.style.transform='translate(-4px, -2px) scale(0.9)';})()`).catch(() => {});
    await paint(from);

    // Drag down: one visual step per line, faster on long ranges, a little
    // uneven like a hand on a mouse. Whole selection bounded at ~0.6s.
    const lines = Math.max(1, to - from);
    const stepMs = Math.min(22, Math.max(7, 550 / lines));
    const bottom = lastVisible ? lastVisible.y + lastVisible.height / 2 : first.y + lines * first.height;
    for (let n = from + 1; n <= to; n++) {
      const t = (n - from) / lines;
      const y = first.y + first.height / 2 + (bottom - first.y - first.height / 2) * t;
      const x = first.x + 6 + Math.min(240, (n - from) * 9) + between(-3, 3);
      await page.evaluate(`(function(){var c=document.getElementById('playwright-virtual-mouse');if(c){c.style.left='${x.toFixed(1)}px';c.style.top='${y.toFixed(1)}px';}})()`).catch(() => {});
      await paint(n);
      await sleep(jitter(stepMs, 0.35));
    }
    // Sometimes one line too far, then back up onto the last one.
    if (between(0, 1) < 0.25 && (await rowBox(to + 1))) {
      const yo = bottom + first.height;
      await page.evaluate(`(function(){var c=document.getElementById('playwright-virtual-mouse');if(c){c.style.top='${yo.toFixed(1)}px';}})()`).catch(() => {});
      await paint(to + 1);
      await sleep(between(140, 260));
      await page.evaluate(`(function(){var c=document.getElementById('playwright-virtual-mouse');if(c){c.style.top='${bottom.toFixed(1)}px';}})()`).catch(() => {});
      await paint(to);
    }

    // Release, and leave the cursor resting on the selection.
    await sleep(between(50, 110));
    await page.evaluate(`(function(){var c=document.getElementById('playwright-virtual-mouse');if(c)c.style.transform='translate(-4px, -2px) scale(1)';})()`).catch(() => {});
    return Date.now() - started;
  }

  /** Closes the shared browser. Call once, after the last take. */
  async shutdown(): Promise<void> {
    const browser = this.browser;
    this.browser = undefined;
    if (browser) await browser.close().catch(() => {});
    await this.closeMicBrowser();
  }

  /**
   * Step 1 of every take: the doc page, read at human pace, then a taskbar
   * click to whatever comes next.
   *
   * Shared by page and CLI recordings. It used to be written out twice, and the
   * two copies had already drifted apart (different scroll depths, one with the
   * code-block glide and one without).
   *
   * @returns null on success, else a note for `warnings`. The doc site is
   *   external and not the thing under test, so a bad fetch degrades the intro
   *   rather than invalidating the recording.
   */
  private async showDocPage(
    page: Page,
    docUrl: string,
    nextApp: 'vscode' | 'chrome' | 'terminal',
    timeouts: RecorderTimeouts,
    navigateNext?: () => Promise<unknown>,
    docTab?: string,
  ): Promise<string | null> {
    // A spot near (cx, cy), never the same pixel twice: +-60-120 px on each axis.
    const near = (cx: number, cy: number): [number, number] => [
      cx + (between(0, 1) < 0.5 ? -1 : 1) * between(60, 120),
      cy + (between(0, 1) < 0.5 ? -1 : 1) * between(60, 120),
    ];
    console.log(`\n📖 Step 1: Navigating to Official Doc (${docUrl})...`);
    try {
      await carryCursorToNextPage(page);
      await page.goto(docUrl, { waitUntil: 'domcontentloaded', timeout: timeouts.docNavMs });

      // Fast check for doc header / content readiness
      await page
        .waitForSelector(SELECTORS.docContentReady, { state: 'visible', timeout: 5000 })
        .catch(() => {});

      // Overlays go on immediately so the taskbar is present from the first
      // frame. They survive hydration on their own now -- ensureOverlays
      // installs a MutationObserver that re-attaches them if React deletes
      // them while reconciling <html>.
      await ensureOverlays(page, 'chrome');

      // Scrolling is the part that must wait: a hydration remount snaps the
      // page back to the top mid-scroll. Start the wait now and let the intro
      // play over it rather than stalling on a frozen frame.
      // The docs site no longer remounts <html> on hydration, so the old probe never fired and
      // every take sat 15 s on a still cursor. Wait instead until the page height
      // stops changing (settled ~1 s), capped at 6 s.
      const hydration = waitForDocSettled(page, 6000);

      // Crisp pause so viewer registers the doc title, then glide straight into reading
      {
        const [rx, ry] = near(960, 380);
        await humanGlide(page, rx, ry);
      }

      if (!(await hydration)) {
        console.warn(`   ⚠️ Doc page height still changing after 6s; scrolling anyway.`);
      }

      // The page's code tabs on the framework under test (`docTab`), clicked as a reader would.
      if (docTab) {
        const tab = await selectDocTab(page, docTab);
        console.log(`   Doc tab "${docTab}": ${tab}`);
      }

      // Skim the whole page to the bottom in wheel bursts, so the clip shows
      // all of the doc, then come back up to its first code block.
      console.log(`   Skimming the doc page to the bottom...`);
      // Speed: wheel notches x SCROLL_SPEED (cursor.ts), and 1.8 s of reading pauses across the skim.
      await humanScrollDown(page, 20000, 1800, { toBottom: true });
      // A late hydration remount resets the scroller to the top. If that
      // happened under the skim, do it once more now that the page is settled.
      if ((await docScrollTop(page)) < 200) {
        console.log(`   Page snapped back to the top (late hydration); skimming again...`);
        await pause(400);
        await humanScrollDown(page, 20000, 1800, { toBottom: true });
      }
      await pause(300);
      // Error clips: the evidence highlight is the doc selection; a generic snippet drag first
      // reads as a stray selection of the wrong block.
      const codeBox = await scrollDocCodeBlockIntoView(page);
      if (codeBox) {
        // Select the snippet on the doc page with the cursor -- the same
        // gesture the IDE step makes on the project file a moment later, so
        // the two read as "this code, in our file".
        await dragSelectDocCode(page, codeBox);
      } else {
        const [rx, ry] = near(650, 450);
        await humanGlide(page, rx, ry);
      }
      // A beat on the selected snippet before switching apps.
      await pause(500);

      console.log(`   🖱️ Switching to ${nextApp} via Windows 11 Taskbar...`);
      await clickTaskbarApp(page, nextApp, navigateNext);
      return null;
    } catch (e) {
      const note = `Doc page (${docUrl}): ${diagnoseError(e, 'doc-page')}`;
      console.warn(`⚠️ Doc navigation notice -- ${note}`);
      await sleep(600);
      return note;
    }
  }

  /**
   * Step 2: the simulated IDE, one tab per file, each scrolled to and rested on
   * its highlighted range.
   *
   * Served from `origin` via an intercepted route and navigated to, rather
   * than document.write()-ed into the doc page. document.write leaves the
   * document's URL as the doc URL, so the doc page is only ever one renderer
   * hiccup away from resurfacing -- and because the IDE HTML wipes the doc's
   * <link> tags, when it does come back it comes back unstyled. A real
   * navigation destroys that document outright. It also makes the IDE -> demo
   * hop a SAME-ORIGIN navigation, so there is no cross-origin process swap. The
   * response is fulfilled from memory, and the IDE paints #1e1e1e -- matching
   * the browser's --background-color launch arg, so there is no white flash.
   *
   * Throws on failure: the IDE view is generated from local files, so a
   * failure here is a real defect in this repo, never a flaky-network excuse.
   */
  /**
   * Every page clip shows the installed versions: append a
   * VERSIONS.md tab (scrolled, never selected, no mark) unless the page already
   * lists one. Found by walking up from each tab's folder to the repo root, so
   * frontend/, my-copilot-app/ and the RN root copy all resolve. Missing (local
   * runs before CI writes it) -> skipped with a log line.
   */
  private withVersionsTab(tabs: IdeTabConfig[]): IdeTabConfig[] {
    if (tabs.some((t) => basename(t.filePath) === 'VERSIONS.md')) return tabs;
    const seen = new Set<string>();
    for (const t of tabs) {
      let dir = dirname(t.filePath.split('\\').join('/'));
      for (;;) {
        const rel = dir === '.' || dir === '' ? 'VERSIONS.md' : `${dir}/VERSIONS.md`;
        if (!seen.has(rel)) {
          seen.add(rel);
          const full = join(this.rootDir, rel);
          if (existsSync(full)) {
            const n = readFileSync(full, 'utf-8').split(/\r?\n/).length;
            console.log(`   📋 Adding ${rel} tab (installed versions).`);
            return [...tabs, { filePath: rel, startLine: 1, endLine: Math.max(1, Math.min(n, 20)), scrollOnly: true }];
          }
        }
        if (dir === '.' || dir === '' || dir === '/') break;
        dir = dirname(dir);
      }
    }
    console.log('   ℹ️  No VERSIONS.md found (written in CI), versions tab skipped.');
    return tabs;
  }

  /**
   * Builds the IDE window and registers its in-memory route, so the switch
   * into it can start the moment the taskbar tile is clicked (building it
   * after the click -- highlighting every file -- was most of a 2.8 s switch).
   */
  private async prepareIde(page: Page, tabs: IdeTabConfig[], origin: string): Promise<string> {
    const [first, ...extra] = tabs;
    const ideHtml = await generateIdeHtml(
      this.rootDir,
      first.filePath,
      first.startLine,
      first.endLine,
      extra,
      0,
    );
    const ideUrl = new URL(IDE_ROUTE_PATH, origin).toString();
    await page.route(ideUrl, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: withWindowFade(ideHtml) }),
    );
    return ideUrl;
  }

  private async showIde(
    page: Page,
    tabs: IdeTabConfig[],
    origin: string,
    opts: { dwellMs: number; clickTabs: boolean; preparedUrl?: string; alreadyOpen?: boolean },
  ): Promise<void> {
    const ideUrl = opts.preparedUrl ?? (await this.prepareIde(page, tabs, origin));
    if (!opts.alreadyOpen) {
      await carryCursorToNextPage(page);
      await page.goto(ideUrl, { waitUntil: 'commit', timeout: 20000 });
    }
    await page.waitForSelector('#ide-view-0', { state: 'attached', timeout: 15000 });
    // Line positions depend on the embedded code font: measure only once it is in.
    await page.evaluate(() => (document as any).fonts?.ready).catch(() => {});
    await ensureOverlays(page, 'vscode');
    await sleep(150);

    for (let idx = 0; idx < tabs.length; idx++) {
      if (idx > 0) {
        console.log(`   🖱️ Switching tab to ${basename(tabs[idx].filePath)} in VS Code...`);
        const tabLocator = page.locator(`#ide-tab-${idx}`);
        const tBox = opts.clickTabs && (await tabLocator.isVisible().catch(() => false))
          ? await tabLocator.boundingBox()
          : null;
        if (tBox) {
          await humanGlide(page, tBox.x + tBox.width / 2, tBox.y + tBox.height / 2, 18);
          await humanClick(page);
        } else {
          await page.evaluate(`window.switchIdeTab && window.switchIdeTab(${idx})`);
        }
        await sleep(idx > 0 && !opts.clickTabs ? 500 : 300);
      }

      // A plain scroll when the range is (nearly) the whole file: a whole-file drag reads as select-all.
      const full = join(this.rootDir, tabs[idx].filePath);
      const lines = tabs[idx].scrollOnly || !existsSync(full) ? [] : readFileSync(full, 'utf-8').split(/\r?\n/);
      const span = tabs[idx].endLine - tabs[idx].startLine + 1;
      const wholeFile = lines.length > 12 && span >= 0.9 * lines.length;
      const plain = Boolean(tabs[idx].scrollOnly) || wholeFile;

      // Scroll, then select the snippet by hand -- scoped to the active tab.
      await humanScrollCodeViewport(page, tabs[idx].startLine, idx);
      const dragMs = plain ? 0 : await this.dragSelectSnippet(page, idx, tabs[idx].startLine, tabs[idx].endLine);
      // The drag is time spent looking at the code, so it comes out of the
      // dwell rather than on top of it; the take stays the same length.
      await pause(
        // Minimum dwell per tab: 1500 ms scroll-only, 1100 ms plain, 400 ms after a drag.
        tabs[idx].scrollOnly ? Math.max(1500, opts.dwellMs) : plain ? Math.max(1100, opts.dwellMs) : Math.max(400, opts.dwellMs - dragMs),
      );
    }

    // Bounded, because unbounded it can hang the whole run. `unroute` waits for
    // in-flight handlers of the route it removes, and after some doc pages one
    // never settles: seen 4/4 on the Learning page, whose embedded video is the one
    // thing it has that the others don't. The IDE window is finished with by
    // now either way, and a leftover handler on a URL nothing else requests is
    // harmless.
    await Promise.race([page.unroute(ideUrl).catch(() => {}), sleep(3000)]);
  }

  /**
   * Navigates to a terminal window and plays a cast through to the end.
   *
   * The frontend does not have to be running: the page is served by
   * intercepting a URL on the frontend's origin and fulfilling it from memory,
   * exactly as the simulated IDE is, so nothing reaches the network.
   *
   * Replay is driven inside the page rather than by writing bytes over CDP,
   * which would put a round trip between every character.
   */
  private async playCastInTerminal(
    page: Page,
    opts: { cast: Cast; title?: string; origin?: string },
  ): Promise<void> {
    const terminalUrl = await this.openTerminalWindow(page, opts);

    await page.evaluate(`window.__startCastReplay && window.__startCastReplay()`);

    // The replay's own duration plus slack. A cast that plays for four minutes
    // needs a wait longer than four minutes, so this cannot be a constant.
    const replayTimeoutMs = castDuration(opts.cast) * 1000 + 60_000;
    await page.waitForFunction(`window.__castReplayDone === true`, undefined, {
      timeout: replayTimeoutMs,
      polling: 250,
    });

    // The route stays registered for the life of the page; unrouting keeps a
    // second terminal segment on the same page from being served the first
    // one's HTML.
    // Bounded for the same reason as the IDE route above.
    await Promise.race([page.unroute(terminalUrl).catch(() => {}), sleep(3000)]);
  }

  /** Serves the terminal window for `opts.cast` and navigates to it. Returns its URL. */
  private async openTerminalWindow(
    page: Page,
    opts: { cast: Cast; title?: string; origin?: string; viaTaskbar?: boolean },
  ): Promise<string> {
    const terminalHtml = generateTerminalHtml({ cast: opts.cast, title: opts.title });
    const terminalUrl = new URL(
      TERMINAL_ROUTE_PATH,
      opts.origin ?? PROJECT.frontendUrl,
    ).toString();

    await page.route(terminalUrl, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: terminalHtml,
      }),
    );
    const go = () => page.goto(terminalUrl, { waitUntil: 'commit', timeout: 20000 });
    let opened = false;
    if (opts.viaTaskbar) {
      try {
        await clickTaskbarApp(page, 'terminal', async () => {
          await go();
          opened = true;
        });
      } catch {
        // The page under it may be wedged (an error overlay, a dead renderer): just open it.
      }
    }
    if (!opened) {
      await carryCursorToNextPage(page);
      await go();
    }
    await page.waitForSelector('#term-host', { state: 'attached', timeout: 15000 });
    await page.evaluate('window.__termReady').catch(() => {});
    await ensureOverlays(page, 'terminal');
    await sleep(150);
    return terminalUrl;
  }

  /** A failed take: the diagnosed error, the browser console and this take's slice of the server logs go to `videos/logs/<page-id>.error.log`. Nothing is shown on camera. */
  private writeErrorLog(pageId: string, error: string, consoleEntries: ConsoleEntry[], logs: LogSource[], logsDir: string): void {
    try {
      const file = writeFailureLog(logsDir, buildFailureEvidence({ pageId, error, consoleEntries, logs }));
      console.log(`   📝 Error log: ${file}`);
    } catch (e) {
      console.warn(`   Could not write the error log: ${e}`);
    }
  }

  /**
   * Films a captured CLI session: the doc page it belongs to, then a terminal
   * window replaying the cast.
   *
   * Deliberately reads from a cast rather than driving a live terminal. The CLI
   * has already run, once, under `npm run capture` — this is the render pass,
   * so a re-shoot costs seconds and never re-scaffolds a project or asks anyone
   * to sign in again. See `core/cli/cast.ts`.
   */
  async recordCliFlow(req: CliRecordRequest): Promise<RecordResult> {
    console.log(`\n======================================================`);
    console.log(`🎬 RECORDING CLI: ${req.name} (${req.id})`);
    console.log(`======================================================`);

    seedTake(req.id);
    resetIdle();
    restCursorSomewhere();

    const warnings: string[] = [];
    const timeouts = timeoutsFor();
    let recordError: string | undefined;
    let finalSavedFilename = '';

    const { browser, context, page } = await this.openStage(req.docUrl);

    try {
      // ----------------------------------------------------
      // STEP 1: THE DOC PAGE THIS FLOW IS EVIDENCE FOR
      // ----------------------------------------------------
      if (req.docUrl) {
        mark('doc');
        const note = await this.showDocPage(
          page,
          req.docUrl,
          req.ideTabs?.length ? 'vscode' : 'terminal',
          timeouts,
        );
        if (note) warnings.push(note);
      }

      // ----------------------------------------------------
      // STEP 1b: THE CODE THE FINDING IS ABOUT
      // ----------------------------------------------------
      if (req.ideTabs?.length) {
        mark('ide');
        console.log(`\n💻 Step 1b: Showing ${req.ideTabs.length} file(s) in VS Code...`);
        await this.showIde(page, req.ideTabs, PROJECT.frontendUrl, {
          dwellMs: req.ideDwellMs ?? 3800,
          clickTabs: false,
        });
        console.log(`   🖱️ Switching to Terminal via Windows 11 Taskbar...`);
        await clickTaskbarApp(page, 'terminal');
      }

      // ----------------------------------------------------
      // STEP 2: TERMINAL WINDOW REPLAYING THE CAPTURED SESSION
      // ----------------------------------------------------
      for (const [i, segment] of req.segments.entries()) {
        mark('terminal', segment.title);
        console.log(
          `\n⌨️  Step 2.${i + 1}: Replaying ${segment.title ?? 'terminal cast'} ` +
            `(${segment.cast.events.length} events, ${castDuration(segment.cast).toFixed(1)}s)...`,
        );
        await this.playCastInTerminal(page, {
          cast: segment.cast,
          title: segment.title,
        });
      }

      console.log(`   ✅ Replay complete (${req.segments.length} segment(s)).`);
    } catch (e) {
      recordError = `CLI replay failed: ${diagnoseError(e, 'cli-replay')}`;
      console.error(`❌ ${recordError}`);
    } finally {
      finalSavedFilename = await this.closeStage(
        browser,
        context,
        page,
        req.filename,
        !recordError,
        req.subdir,
      );
    }

    return {
      success: !recordError,
      filename: finalSavedFilename,
      error: recordError,
      warnings,
    };
  }

  /**
   * Fast mode (probe): no doc page, IDE or terminal replay, no video,
   * no human pacing. Opens the demo like STEP 3 of a take and runs the page's own action, so
   * every checkpoint() it makes runs. Stops when the action returns, at the first failed
   * checkpoint, or at the cap. Writes videos/probe/<id>/final.png (+ failure.png) and result.json.
   */
  async probePage(config: PageRecordConfig): Promise<ProbeOutcome> {
    const out = join(this.videosDir, 'probe', config.id);
    mkdirSync(out, { recursive: true });
    for (const f of ['failure.png', 'result.json']) rmSync(join(out, f), { force: true });
    seedTake(config.id);
    const started = Date.now();
    const sec = (): number => Math.round((Date.now() - started) / 100) / 10;
    const timeouts = timeoutsFor(config);
    const capS = this.opts.actionCapS ?? 300;
    const warnings: string[] = [];
    const failures: string[] = [];
    const ctx: ActionContext = {
      warn: (m) => warnings.push(m),
      fail: (m) => failures.push(m),
      timeouts,
    };
    const result: ProbeOutcome = {
      id: config.id, ok: false, secs: 0, checks: [], reply: '',
      errorsOnScreen: [], consoleErrors: [], failedRequests: [], warnings,
    };
    const finish = (): ProbeOutcome => {
      result.secs = sec();
      writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 1));
      return result;
    };

    let service: RunningService | undefined;
    if (config.devServer) {
      try {
        service = await startService(
          { warmUrl: config.demoUrl, port: Number(new URL(config.devServer.originUrl).port) || undefined, ...config.devServer },
          { rootDir: this.rootDir, title: config.devServer.title },
        );
      } catch (e) {
        result.error = `Dev server failed to start: ${e instanceof Error ? e.message : String(e)}`;
        return finish();
      }
    }

    const probeBrowser = await this.browserFor([], !this.opts.headed, config.fakeMicWav);
    const context = await probeBrowser.newContext({
      ...(config.fakeMicWav ? { permissions: this.micSetup(config.fakeMicWav).permissions } : {}),
      viewport: { width: 1920, height: 1080 },
      colorScheme: 'dark',
    });
    const page = await context.newPage();
    startTimeline(page);
    page.on('dialog', (d) => void d.accept().catch(() => {}));
    page.on('response', (r) => {
      if (r.status() >= 400) result.failedRequests.push(`${sec()}s ${r.status()} ${r.request().method()} ${r.url().slice(0, 160)}`);
    });
    page.on('requestfailed', (r) => {
      result.failedRequests.push(`${sec()}s FAILED ${r.method()} ${r.url().slice(0, 160)} ${r.failure()?.errorText ?? ''}`);
    });
    const console_ = captureConsole(page);
    let failShot = false;
    let error: string | undefined;
    let watch: ReturnType<typeof setInterval> | undefined;
    try {
      mark('demo');
      followDemoColorScheme(page, config.demoUrl);
      const response = await page.goto(config.demoUrl, { waitUntil: 'domcontentloaded', timeout: timeouts.demoNavMs });
      const status = response?.status() ?? 0;
      if (status >= 400 && !config.demoMayError) throw new Error(`Demo route returned HTTP ${status} (${config.demoUrl})`);
      if (config.demoMayError) {
        await page.waitForSelector(SELECTORS.chatReady, { state: 'visible', timeout: 15000 }).catch(() => {});
      } else {
        await page.waitForSelector(SELECTORS.chatReady, { state: 'visible', timeout: timeouts.chatReadyMs });
        await dismissNextIssues(page);
      }

      await watchExpectedUi(page);
      await startRunWatch(page);
      setExpectUi(config.expectUi);
      mark('action');
      const action = executePageAction(page, config, this.rootDir, ctx).then(() => 'done' as const);
      action.catch(() => {}); // may still be running when the probe ends early
      const failedCheck = new Promise<'check'>((res) => {
        watch = setInterval(() => {
          if (timelineCheckpoints().some((c) => !c.ok)) res('check');
        }, 250);
      });
      const cap = new Promise<'cap'>((res) => setTimeout(() => res('cap'), capS * 1000).unref());
      const how = await Promise.race([action, failedCheck, cap]);
      if (how === 'check') {
        result.endedEarly = true;
        failShot = true;
        await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
      } else if (how === 'cap') {
        failures.push(`action did not finish within ${capS}s`);
      }
      if (failures.length) error = failures.join('; ');
    } catch (e) {
      error = `Demo step failed: ${diagnoseError(e, config.demoUrl)}`;
    } finally {
      if (watch) clearInterval(watch);
    }

    await checkExpectUi(page, 'end').catch(() => {});
    const breaking = distinctErrors(breakingErrors(console_.entries));
    if (!error && breaking.length) error = `The app threw (${breaking.length} distinct error(s)), first: ${breaking[0]}`;
    result.consoleErrors = distinctErrors(console_.entries).slice(0, 40);
    console_.stop();

    await page.screenshot({ path: join(out, 'final.png') }).catch(() => {});
    const replies: string[] = await page
      .locator(SELECTORS.assistantMessage)
      .evaluateAll((els) => els.map((e) => ((e as HTMLElement).innerText || '').trim()).filter(Boolean))
      .catch(() => []);
    result.reply = (replies[replies.length - 1] ?? '').slice(0, 2000);
    const body: string = await page.locator('body').innerText().catch(() => '');
    result.errorsOnScreen = [...new Set(body.split('\n').map((l) => l.trim()).filter((l) => l.length < 300 && PROBE_ERROR_TEXT.test(l)))].slice(0, 20);

    await endTimeline().catch(() => {}); // settles outstanding checkpoints
    result.checks = timelineCheckpoints().map(({ label, expect, observed, ok }) => ({ label, expect, observed, ok }));
    { const rs = runState(page); result.run = { seen: rs.seen, active: rs.active, lastError: rs.lastError?.message }; }
    const badCheck = result.checks.find((c) => !c.ok);
    if (!error && badCheck) error = `checkpoint failed: ${badCheck.label} (expected ${badCheck.expect}, saw ${badCheck.observed ?? 'nothing'})`;
    if (error && !failShot) await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
    result.failedRequests = result.failedRequests.filter((f) => !PROBE_NOISE.test(f)).slice(0, 40);
    result.error = error?.replace(/\u001b\[[0-9;]*m/g, ''); // no terminal colour codes in json
    result.ok = !error;

    await context.close().catch(() => {});
    if (service) await service.stop().catch(() => {});
    return finish();
  }

  async recordPage(config: PageRecordConfig): Promise<RecordResult> {
    if (this.opts.fast) {
      const r = await this.probePage(config);
      return { success: r.ok, filename: '', error: r.error, warnings: r.warnings, consoleErrors: r.consoleErrors };
    }
    // Only working pages are filmed (core/working.ts). The CLI drops the others before this; this is the backstop.
    const status = pageStatuses(join(this.rootDir, 'assignment.json')).get((config.docPath ?? '').replace(/^\/+|\/+$/g, '').toLowerCase());
    if (status !== undefined && status !== '✅') {
      console.log(`⏸️ Not filmed, status ${status}: ${config.id}`);
      return { success: false, filename: '', error: `not filmed: page status is ${status}`, warnings: [] };
    }
    console.log(`\n======================================================`);
    console.log(`🎬 RECORDING: ${config.name} (${config.id})`);
    console.log(`======================================================`);

    seedTake(config.id);
    resetIdle();
    restCursorSomewhere();

    const timeouts = timeoutsFor(config);
    let recordSuccess = false;
    let recordError: string | undefined;
    let finalSavedFilename = '';
    const warnings: string[] = [];

    // Where the server logs stand as this take begins. If it fails, the
    // evidence shown is this page's slice of the logs, not the whole run's.
    const logsDir = join(this.videosDir, 'logs');
    const logSources: LogSource[] = snapshotLogOffsets(logsDir, [join(this.rootDir, 'logs')]);

    /** A step that renders the thing under test failed -- the video is not usable. */
    const fail = (message: string): void => {
      if (!recordError) recordError = message;
    };

    // What the page handler reports. `fail` does not throw: the take runs to
    // the end so the clip still shows the failure, and the verdict is applied
    // once the handler returns.
    const actionFailures: string[] = [];
    const ctx: ActionContext = {
      warn: (message) => {
        warnings.push(message);
        console.log(`   ⚠️  ${message}`);
      },
      fail: (message) => {
        actionFailures.push(message);
        console.error(`   ❌ ${message}`);
      },
      timeouts,
    };

    // A page that brings its own dev server starts it before anything is filmed:
    // the boot cast has to exist before it can be replayed, and the app has to be
    // serving before the demo step reaches it. Failing here aborts the recording
    // rather than producing a full-length video of a connection refused.
    let service: RunningService | undefined;
    if (config.devServer) {
      try {
        service = await startService(
          {
            // The page the demo step opens is the page worth warming — see
            // `warmUrl` in service.ts. The port comes from where the demo will
            // be reached, so a squatter there is caught before anything is
            // filmed. Config may still override either.
            warmUrl: config.demoUrl,
            port: Number(new URL(config.devServer.originUrl).port) || undefined,
            ...config.devServer,
          },
          {
            rootDir: this.rootDir,
            title: config.devServer.title,
          },
        );
      } catch (e) {
        const detail = e instanceof ServiceStartError ? `\n${e.tail}` : '';
        const error = `Dev server failed to start: ${e instanceof Error ? e.message : String(e)}${detail}`;
        // No browser to film this in; the log file is the only evidence.
        try {
          writeFailureLog(logsDir, buildFailureEvidence({ pageId: config.id, error, logs: logSources }));
        } catch {}
        return { success: false, filename: '', error, warnings: [] };
      }
    }

    const { browser, context, page } = await this.openStage(config.docUrl, config.docStorage, config.fakeMicWav);

    // Console errors, page errors and failed backend requests, kept rather than
    // printed and forgotten. They go on the result so the summary and the
    // results file can show them next to the clip they belong to. Started at the
    // demo step, not here: the doc site's own console is not under test, and
    // it logs a dozen hydration errors of its own on every load.
    let console_: ReturnType<typeof captureConsole> | undefined;

    // Attach global dialog handler so unexpected alerts don't stall recordings
    page.on('dialog', async (dialog) => {
      console.log(`   [Dialog Event] "${dialog.message()}"`);
      await sleep(400);
      try {
        await dialog.accept();
      } catch {}
    });

    try {
      // ----------------------------------------------------
      // STEP 1: OFFICIAL DOC PAGE & HUMAN READING SCROLL
      // ----------------------------------------------------
      // A docOnly page has nothing after the doc read: no source worth
      // showing, no dev server, no route to drive. Hold on the page, then the
      // take is done -- and the taskbar click into VS Code is skipped, since
      // there is no VS Code segment to click into.
      if (config.docOnly) {
        mark('doc');
        const docNote = await this.showDocPage(page, config.docUrl, 'chrome', timeouts, undefined, config.docTab);
        if (docNote) warnings.push(docNote);
        console.log(`   📄 Page is doc-only (empty section). Pausing for viewing...`);
        await pause(config.docViewDurationMs ?? 6000);
        console.log(`✅ Doc-only recording completed for ${config.id}.`);
        recordSuccess = !recordError;
        throw new DocOnlyDone();
      }


      mark('doc');
      const ideTabs = this.withVersionsTab([
        { filePath: config.ideFile, startLine: config.startLine, endLine: config.endLine },
        ...(config.extraTabs ?? []),
      ]);
      let ideUrl: string | undefined;
      let ideOpened = false;
      try {
        ideUrl = await this.prepareIde(page, ideTabs, config.demoUrl);
      } catch (e) {
        console.warn(`   ⚠️ IDE prebuild failed, building it after the switch: ${diagnoseError(e, 'ide-simulation')}`);
      }
      const docNote = await this.showDocPage(
        page,
        config.docUrl,
        'vscode',
        timeouts,
        ideUrl
          ? async () => {
              await page.goto(ideUrl!, { waitUntil: 'commit', timeout: 20000 });
              ideOpened = true;
            }
          : undefined,
        config.docTab,
      );
      if (docNote) warnings.push(docNote);

      // ----------------------------------------------------
      // STEP 2: SHOW PROJECT CODE IN VS CODE IDE WITH SNIPPET SELECTION
      // ----------------------------------------------------
      mark('ide');
      const hasExtraTabs = Boolean(config.extraTabs && config.extraTabs.length > 0);
      console.log(
        `\n💻 Step 2: Displaying Project Code in VS Code IDE (${config.ideFile}: lines ${config.startLine}-${config.endLine})...`,
      );
      try {
        await this.showIde(page, ideTabs, config.demoUrl, {
          dwellMs: hasExtraTabs ? 900 : 1100,
          clickTabs: true,
          preparedUrl: ideUrl,
          alreadyOpen: ideOpened,
        });

        // Straight to the terminal when this page has a server to show starting;
        // otherwise back to the browser for the demo.
        const nextApp = service ? 'terminal' : 'chrome';
        console.log(`   🖱️ Switching to ${nextApp} via Windows 11 Taskbar...`);
        await clickTaskbarApp(page, nextApp);
      } catch (e) {
        const msg = `IDE view failed: ${diagnoseError(e, 'ide-simulation')}`;
        fail(msg);
        console.error(`❌ ${msg}`);
        await sleep(600);
      }

      // ----------------------------------------------------
      // STEP 2b: THE DEV SERVER BOOTING, IN A TERMINAL
      // ----------------------------------------------------
      if (service) {
        mark('terminal', 'dev server boot');
        console.log(
          `\n⌨️  Step 2b: Replaying dev server boot (${service.bootSeconds}s to ready)...`,
        );
        try {
          await this.playCastInTerminal(page, {
            cast: compressCast(service.cast, {
              maxGapSec: config.devServer?.render?.maxGapSec ?? 0.8,
              speed: config.devServer?.render?.speed ?? 1.6,
            }),
            title: config.devServer?.title,
          });
          console.log(`   🖱️ Switching back to Chrome via Windows 11 Taskbar...`);
          await clickTaskbarApp(page, 'chrome');
        } catch (e) {
          // The server is up — that was proven before filming started — so a
          // failure here is the replay, not the project. Note it and carry on to
          // the demo rather than throwing away a recording of a working app.
          const note = `Dev server terminal replay: ${diagnoseError(e, 'cli-replay')}`;
          warnings.push(note);
          console.warn(`⚠️ ${note}`);
        }
      }

      // ----------------------------------------------------
      // STEP 3: FRONTEND DEMO PAGE & TAILORED ACTION EXECUTION
      // ----------------------------------------------------
      mark('demo');
      console.log(`\n🚀 Step 3: Opening Demo (${config.demoUrl})...`);
      console_ = captureConsole(page);
      try {
        // Belt-and-braces: paint the outgoing document dark so that even a slow
        // demo compile holds on a dark frame rather than anything bright.
        await page.evaluate(`
          (function() {
            document.body.style.backgroundColor = '#0f172a';
            document.body.style.transition = 'none';
          })()
        `).catch(() => {});

        // The demo origin is filmed in DEMO_COLOR_SCHEME (light by default); see there for why.
        // Applied on the navigation request, not now: the outgoing window keeps its own look.
        followDemoColorScheme(page, config.demoUrl);

        const response = await page.goto(config.demoUrl, {
          waitUntil: 'domcontentloaded',
          timeout: timeouts.demoNavMs,
        });

        // A 404/500 used to sail through as a PASS -- the route simply did not exist.
        const status = response?.status() ?? 0;
        if (status >= 400 && config.demoMayError) {
          // Expected: the doc's code errors on this route. Film it; the page action continues.
          console.warn(`   ⚠️ Demo route returned HTTP ${status} (expected for this page: demoMayError).`);
        } else if (status >= 400) {
          throw new Error(
            `Demo route returned HTTP ${status} (${config.demoUrl})`,
          );
        }

        // Our demo pages are App Router too, so React will delete the overlays
        // when it hydrates -- but the guard inside ensureOverlays re-attaches
        // them. No wait here: nothing scrolls this page, and if hydration has
        // already finished the probe would never fire and just burn its timeout.
        await ensureOverlays(page, 'chrome');

        // Wait for page body and chat element readiness
        console.log(`   ⏳ Waiting for Next.js compilation & React hydration to settle...`);
        await page.waitForSelector('body', { timeout: 10000 }).catch(() => {});

        // Next.js dev refuses its own chunks when the page is opened on a host
        // it does not list -- 127.0.0.1 instead of localhost, typically. The
        // page paints from the server render, React never hydrates, and the
        // take then spends two minutes retyping into a composer that cannot
        // submit. The 403s are on the console the moment the page loads, so
        // say what happened now rather than "agent never responded" later.
        const blocked = console_?.entries.find(
          (e) => /\/_next\/static\/.*(403|ERR_ABORTED)/.test(e.text) || /Blocked cross-origin/i.test(e.text),
        );
        if (blocked) {
          throw new Error(
            `Next.js dev server refused its own chunks (${blocked.text.slice(0, 120)}). ` +
              `The page will never hydrate. Open the frontend on the host Next lists as Local -- ` +
              `usually http://localhost:<port>, not 127.0.0.1 -- or add the host to allowedDevOrigins in next.config.`,
          );
        }
        // No .catch() here: if the demo never renders an interactive surface there
        // is nothing to record, and that must fail rather than warn.
        if (config.demoMayError) {
          // The route may never render a chat: settle on whatever it shows (usually the error overlay).
          await page.waitForSelector(SELECTORS.chatReady, { state: 'visible', timeout: 15000 }).catch(() => {});
          await sleep(1000);
        } else {
          await page.waitForSelector(SELECTORS.chatReady, {
            state: 'visible',
            timeout: timeouts.chatReadyMs,
          });
          await sleep(1000);
          await dismissNextIssues(page);
        }

        // Dispatch specific demo actions
        await watchExpectedUi(page);
        await startRunWatch(page);
        setExpectUi(config.expectUi);
        mark('action');
        await executePageAction(page, config, this.rootDir, ctx);
        await checkExpectUi(page, 'end');

        if (actionFailures.length > 0) {
          throw new Error(actionFailures.join('; '));
        }

        console.log(`✅ Demo execution completed for ${config.id}.`);
        await pause(1500);
      } catch (e) {
        await checkExpectUi(page, 'end').catch(() => {}); // no-op when the action already ended
        const msg = `Demo step failed: ${diagnoseError(e, config.demoUrl)}`;
        fail(msg);
        console.error(`\n❌ [Demo Failure on ${config.id}]:\n${msg}\n`);
        await sleep(1000);
      }

      recordSuccess = !recordError;
    } catch (err: any) {
      if (!(err instanceof DocOnlyDone)) {
        recordError = err?.message || String(err);
        recordSuccess = false;
        console.error(`❌ Recording error for ${config.id}:`, recordError);
      }
    } finally {
      console_?.stop();

      // The app throwing is a failure, not a footnote. It used to become one
      // warning line, so a page that crashed mid-take still reported PASS*.
      const breaking = distinctErrors(breakingErrors(console_?.entries ?? []));
      if (!recordError && breaking.length > 0) {
        recordError =
          `The app threw during the take (${breaking.length} distinct error(s)), first: ${breaking[0]}`;
        recordSuccess = false;
        console.error(`\n❌ [Page error on ${config.id}]: ${recordError}\n`);
      }

      // A failed take is not delivered: its error goes to videos/logs/<id>.error.log.
      if (recordError) {
        mark('failure', recordError.slice(0, 160));
        this.writeErrorLog(config.id, recordError, console_?.entries ?? [], logSources, logsDir);
      }

      finalSavedFilename = await this.closeStage(
        browser,
        context,
        page,
        config.filename ?? config.id,
        recordSuccess,
      );

      // Always, including on the failure paths above: a dev server left running
      // holds its port, and the next page in the run would find it occupied and
      // silently record against the previous package manager's app.
      if (service) {
        console.log(`   🛑 Stopping dev server...`);
        await service.stop();
      }
    }

    const consoleErrors = distinctErrors(console_?.entries ?? []);
    if (consoleErrors.length > 0) {
      warnings.push(
        `Browser console: ${consoleErrors.length} distinct error(s), first: ${consoleErrors[0]}`,
      );
    }

    return {
      success: recordSuccess,
      filename: finalSavedFilename,
      error: recordError,
      warnings,
      consoleErrors,
    };
  }
}
