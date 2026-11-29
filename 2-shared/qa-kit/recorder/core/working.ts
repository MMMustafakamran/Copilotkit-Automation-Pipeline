import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Only working pages are filmed. A page is working when its entry in the repo's assignment.json
 * (matched by docPath) has status ✅. A page that is ❌ / ⚠️ / N/A is still built, probed and
 * logged in FINDINGS.md, but it gets no clip. A recorder page with no assignment entry is filmed
 * (with a warning), so a new page is never dropped silently.
 */
const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const norm = (s: string | null | undefined) => (s ?? '').replace(/^\/+|\/+$/g, '').toLowerCase();

export function pageStatuses(file = path.join(REPO_ROOT, 'assignment.json')): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(file)) return out;
  for (const p of JSON.parse(readFileSync(file, 'utf8')).pages ?? []) out.set(norm(p.docPath), p.status);
  return out;
}

export function splitWorking<T extends { id: string; docPath?: string | null }>(
  pages: T[],
  statuses = pageStatuses(),
): { working: T[]; notWorking: { page: T; status: string }[]; unknown: T[] } {
  const working: T[] = [];
  const notWorking: { page: T; status: string }[] = [];
  const unknown: T[] = [];
  for (const p of pages) {
    const st = statuses.get(norm(p.docPath));
    if (st === undefined) {
      unknown.push(p);
      working.push(p);
    } else if (st === '✅') working.push(p);
    else notWorking.push({ page: p, status: st });
  }
  return { working, notWorking, unknown };
}
