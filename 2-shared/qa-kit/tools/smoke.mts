/**
 * smoke: does every page load? Opens each recorder page's demo URL in headless Chromium and
 * reports what the browser saw. Nothing is typed, clicked or sent: no prompt, no model call.
 * Used after a build (servers up via start-all.sh), before the first recording run; CI mode=smoke.
 *
 * Run from a repo's autorecorder/ folder:
 *   npx tsx ../.qa/tools/smoke.mts <page-id> [<page-id> ...] [options]
 *   npx tsx ../.qa/tools/smoke.mts --all                      every page not in SKIP_RECORDING
 * Options:
 *   --parallel 3       pages at once (default 3)
 *   --timeout 180      navigation timeout per page, seconds (default 180: a dev server compiles on first hit)
 *   --settle 5         seconds to wait after the load event (default 5)
 * Output: autorecorder/videos/smoke/<page-id>/  page.png, result.json
 *         {id, url, result: loaded|error|skipped, http, secs, overlay, pageErrors, consoleErrors,
 *          failedRequests, problems}; videos/smoke/summary.json + summary.md.
 * Prints one line per page. Always exits 0: it is a report, not a gate.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const cwd = process.cwd();
const imp = (p: string) => import(pathToFileURL(resolve(cwd, p)).href);

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string, d?: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : d;
};
const valued = new Set(['parallel', 'timeout', 'settle']);
const ids: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) { if (valued.has(args[i].slice(2))) i++; continue; }
  ids.push(args[i]);
}

const { PAGES, SKIP_RECORDING = {} } = await imp('config/pages.config.ts');
const { PROJECT } = await imp('config/project.config.ts');
// Playwright is the recorder's own dependency (autorecorder/node_modules), not this folder's.
const { chromium } = createRequire(join(cwd, 'package.json'))('playwright');
const outRoot = join(cwd, 'videos', 'smoke');

const PAR = Math.max(1, Number(opt('parallel', '3')));
const NAV_MS = Math.max(10, Number(opt('timeout', '180'))) * 1000;
const SETTLE_MS = Math.max(0, Number(opt('settle', '5'))) * 1000;

const pages = flag('all') ? PAGES.filter((p: any) => !SKIP_RECORDING[p.id]) : PAGES.filter((p: any) => ids.includes(p.id));
const unknown = ids.filter((i) => !PAGES.some((p: any) => p.id === i));
if (unknown.length) console.error(`unknown page id(s): ${unknown.join(', ')}`);
mkdirSync(outRoot, { recursive: true });

/** Origins that belong to the harness: the frontend, the backend(s), anything on localhost. */
const own = new Set<string>();
for (const u of [PROJECT.frontendUrl, PROJECT.backendUrl, ...((PROJECT as any).backends ?? [])]) {
  try { own.add(new URL(u).origin); } catch {}
}
const isOwn = (url: string) => {
  try {
    const u = new URL(url);
    return own.has(u.origin) || ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(u.hostname);
  } catch { return false; }
};
const NOISE = /favicon|analytics|posthog|segment|sentry|__nextjs_original-stack-frame|hot-update|webpack-hmr|_next\/static\/development/i;

/**
 * Reads framework error overlays and crash pages from the DOM (shadow roots included).
 * Plain JS in a string: tsx compiles a function argument with esbuild's name helpers
 * (`__name(...)`), which do not exist in the page and make the evaluate throw.
 */
const OVERLAY_JS = String.raw`(() => {
  var clip = function (s) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 300); };
  // An element is shown when it has a box inside the viewport and is not hidden by display,
  // visibility or opacity (the Next.js overlay keeps its collapsed dialog in the DOM).
  var shown = function (el) {
    if (!el || (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  var visibleText = function (root) {
    var out = '', w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var el = n.parentElement;
      if (el && el.tagName !== 'STYLE' && el.tagName !== 'SCRIPT' && shown(el)) out += ' ' + n.textContent;
    }
    return out;
  };
  // Next.js: the dev overlay lives in <nextjs-portal>'s shadow root. The "N Issues" pill is there
  // on every page; only an open error dialog (or build-error text) counts.
  var portals = document.querySelectorAll('nextjs-portal');
  for (var i = 0; i < portals.length; i++) {
    var root = portals[i].shadowRoot;
    if (!root) continue;
    var dialog = null, all = root.querySelectorAll('*');
    for (var j = 0; j < all.length && !dialog; j++) {
      var el = all[j];
      var named = el.getAttribute('role') === 'dialog' || el.getAttributeNames().some(function (a) { return /^data-nextjs-(dialog|error-overlay|container-errors)/.test(a); });
      if (!named) continue;
      var b = el.getBoundingClientRect();
      if (b.width > 200 && b.height > 100 && shown(el)) dialog = el;
    }
    if (dialog) return 'next.js overlay: ' + clip(visibleText(dialog) || dialog.innerText);
    var text = visibleText(root);
    var m = /(Unhandled Runtime Error|Failed to compile|Module not found|Build Error|Runtime Error|Server Error|Recoverable Error|Call Stack)/i.exec(text);
    if (m) return 'next.js overlay: ' + clip(text.slice(m.index, m.index + 300));
  }
  // Vite (Vue, Angular's dev server): <vite-error-overlay>, message in its shadow root.
  var vite = document.querySelector('vite-error-overlay');
  if (vite) {
    var vr = vite.shadowRoot, msg = vr && vr.querySelector('.message');
    return 'vite overlay: ' + clip((msg && msg.innerText) || (vr ? visibleText(vr) : ''));
  }
  // webpack-dev-server overlay (older Angular / Vue CLI).
  var wds = document.querySelector('#webpack-dev-server-client-overlay, #webpack-dev-server-client-overlay-div');
  if (wds) {
    var t = '';
    try { t = (wds.contentDocument && wds.contentDocument.body.innerText) || wds.innerText || ''; } catch (e) {}
    return 'webpack overlay: ' + clip(t);
  }
  var body = (document.body && document.body.innerText) || '';
  var crash = /(Application error: a client-side exception has occurred[^\n]*|Internal Server Error|Cannot GET [^\n]*|Unhandled Runtime Error|Failed to compile|Module not found[^\n]*|This page could not be found)/i.exec(body);
  return crash ? 'on page: ' + clip(crash[0]) : null;
})()`;

async function readOverlay(page: any): Promise<string | null> {
  return page.evaluate(OVERLAY_JS).catch((e: any) => `overlay check failed: ${String(e?.message ?? e).slice(0, 120)}`);
}

async function smokeOne(browser: any, p: any): Promise<any> {
  const dir = join(outRoot, p.id);
  mkdirSync(dir, { recursive: true });
  const r: any = { id: p.id, url: p.demoUrl, result: 'loaded', http: null, secs: 0, overlay: null, pageErrors: [], consoleErrors: [], failedRequests: [], problems: [] };
  if (p.devServer) {
    r.result = 'skipped';
    r.problems.push('page boots its own dev server (nothing is listening before its take)');
    writeFileSync(join(dir, 'result.json'), JSON.stringify(r, null, 1));
    return r;
  }
  const started = Date.now();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('dialog', (d: any) => void d.dismiss().catch(() => {}));
  page.on('pageerror', (e: any) => r.pageErrors.push(String(e?.message ?? e).slice(0, 400)));
  page.on('console', (m: any) => {
    if (m.type() === 'error' && !NOISE.test(m.text()) && !r.consoleErrors.includes(m.text().slice(0, 400))) r.consoleErrors.push(m.text().slice(0, 400));
  });
  page.on('response', (res: any) => {
    const u = res.url();
    if (res.status() >= 400 && isOwn(u) && !NOISE.test(u)) r.failedRequests.push(`${res.status()} ${res.request().method()} ${u.slice(0, 160)}`);
  });
  page.on('requestfailed', (req: any) => {
    const u = req.url();
    const why = req.failure()?.errorText ?? '';
    if (isOwn(u) && !NOISE.test(u) && !/ERR_ABORTED/.test(why)) r.failedRequests.push(`FAILED ${req.method()} ${u.slice(0, 160)} ${why}`);
  });
  try {
    const res = await page.goto(p.demoUrl, { waitUntil: 'load', timeout: NAV_MS });
    r.http = res?.status() ?? null;
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(SETTLE_MS);
  } catch (e: any) {
    r.problems.push(`navigation: ${String(e?.message ?? e).split('\n')[0].slice(0, 200)}`);
  }
  r.overlay = await readOverlay(page);
  let overlayNote = '';
  if (r.overlay?.startsWith('overlay check failed')) { overlayNote = r.overlay; r.overlay = null; }
  const bodyText: string = await page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
  await page.screenshot({ path: join(dir, 'page.png') }).catch(() => {});
  await ctx.close().catch(() => {});
  r.secs = Math.round((Date.now() - started) / 100) / 10;

  // Hard problems: the page did not load or shows an error. Soft ones are listed, the page counts as loaded.
  if (r.http != null && r.http >= 400) r.problems.unshift(`HTTP ${r.http}`);
  if (r.overlay) r.problems.push(r.overlay);
  r.problems.push(...r.pageErrors.map((e: string) => `pageerror: ${e}`));
  const hard = r.problems.length > 0;
  if (!bodyText.trim() && !hard) r.problems.push('page is blank (no text in body)');
  if (overlayNote) r.problems.push(overlayNote);
  r.problems.push(...r.failedRequests.map((f: string) => `request: ${f}`));
  r.problems.push(...r.consoleErrors.map((c: string) => `console: ${c}`));
  r.result = hard ? 'error' : 'loaded';
  writeFileSync(join(dir, 'result.json'), JSON.stringify(r, null, 1));
  return r;
}

function writeSummary(results: any[]): void {
  const at = new Date().toISOString();
  const counts = results.reduce((a: any, r: any) => ((a[r.result] = (a[r.result] ?? 0) + 1), a), {});
  writeFileSync(join(outRoot, 'summary.json'), JSON.stringify({ at, frontend: PROJECT.frontendUrl, counts, pages: results }, null, 1));
  const cell = (s: any) => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 180);
  const md = [
    `# smoke ${at}`, '',
    `${results.length} page(s): ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}`, '',
    '| page | result | HTTP | secs | first problem |', '|---|---|---|---|---|',
    ...results.map((r) => `| ${r.id} | ${r.result} | ${r.http ?? '-'} | ${r.secs} | ${cell(r.problems[0])}${r.problems.length > 1 ? ` (+${r.problems.length - 1} more)` : ''} |`),
  ];
  writeFileSync(join(outRoot, 'summary.md'), md.join('\n') + '\n');
}

if (!pages.length) {
  console.error('nothing to smoke');
  writeSummary([]);
  process.exit(0);
}

console.log(`smoke: ${pages.length} page(s), ${PAR} at a time, ${PROJECT.frontendUrl}`);
const results: any[] = [];
let browser: any;
try {
  browser = await chromium.launch({ headless: true });
  const queue = [...pages];
  await Promise.all(Array.from({ length: Math.min(PAR, queue.length) }, async () => {
    while (queue.length) {
      const p = queue.shift();
      let r: any;
      try { r = await smokeOne(browser, p); } catch (e: any) {
        r = { id: p.id, url: p.demoUrl, result: 'error', http: null, secs: 0, problems: [`smoke crashed: ${String(e?.message ?? e).slice(0, 200)}`] };
      }
      results.push(r);
      console.log(`${r.result.padEnd(8)} ${String(r.http ?? '-').padStart(4)} ${String(r.secs).padStart(6)}s  ${p.id.padEnd(32)} ${String(r.problems[0] ?? '').replace(/\s+/g, ' ').slice(0, 100)}`);
    }
  }));
} catch (e: any) {
  console.error(`smoke could not start the browser: ${e?.message ?? e}`);
  for (const p of pages) if (!results.some((r) => r.id === p.id)) results.push({ id: p.id, url: p.demoUrl, result: 'error', http: null, secs: 0, problems: ['browser did not start'] });
} finally {
  await browser?.close().catch(() => {});
}
const order = new Map(pages.map((p: any, i: number) => [p.id, i]));
results.sort((a, b) => (order.get(a.id) as number) - (order.get(b.id) as number));
writeSummary(results);
console.log(`output: ${outRoot}`);
process.exit(0);
