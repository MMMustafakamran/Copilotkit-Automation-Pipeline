import { type Page } from 'playwright';
import { isFast } from '../fast';

/**
 * The small irregularities that make a take read as a person at a desk.
 *
 * Everything here draws from ONE seeded generator, reseeded per take from the
 * page id. Two things follow from that, and both matter:
 *
 * - takes differ from each other: the Quickstart clip does not pause, type and
 *   scroll in exactly the rhythm of the Slots clip, which is the first thing
 *   a viewer notices about automation;
 * - the same take is identical night after night, so two recordings of the
 *   same page can still be compared frame for frame. Plain Math.random would
 *   give the first and lose the second.
 */

let state = 0x9e3779b9;
/**
 * A second stream for idle movement during waits. A wait lasts as long as the
 * agent takes, so the number of idle moves differs between runs; drawing them
 * from the main stream would shift every later pause of the take.
 */
let idleState = 0x85ebca6b;

function step(s: number): [number, number] {
  s = (s + 0x6d2b79f5) | 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

/** mulberry32: small, fast, good enough for pacing. */
function next(): number {
  const [s, v] = step(state);
  state = s;
  return v;
}

/** Draw from the idle stream (see idleState). */
export function idleRand(): number {
  const [s, v] = step(idleState);
  idleState = s;
  return v;
}

/** Reseeds from a string. Call once at the start of every take. */
export function seedTake(id: string): void {
  let h = 2166136261;
  for (const ch of id) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  state = h | 0;
  idleState = (h ^ 0x27d4eb2f) | 0;
  // Discard the first few draws: consecutive seeds otherwise start close.
  next();
  next();
  next();
}

/** Uniform in [0, 1). */
export const rand = (): number => next();

/** Uniform in [lo, hi). */
export const between = (lo: number, hi: number): number => lo + (hi - lo) * next();

/** True with probability p. */
export const chance = (p: number): boolean => next() < p;

/** `ms` varied by ±spread (default ±25%). Never below a quarter of `ms`. */
export function jitter(ms: number, spread = 0.25): number {
  return Math.max(ms * 0.25, ms * (1 + (next() * 2 - 1) * spread));
}

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * How long the dead air in a take lasts, relative to the scripted beats.
 *
 * `AUTORECORD_PACE=0.8` makes every reading and thinking pause 20% shorter.
 * It scales pauses only -- typing rhythm, mouse arcs, click holds and scroll
 * bursts are untouched, so a faster take still moves like the same person, it
 * just lingers less. Clamped so a typo cannot make a clip frantic or glacial.
 */
export const PACE: number = (() => {
  const raw = Number(process.env.AUTORECORD_PACE);
  if (!Number.isFinite(raw) || raw <= 0) return 0.75; // default: pauses 25% shorter (was 1)
  return Math.min(1.5, Math.max(0.5, raw));
})();

/**
 * A reading or thinking pause. Every fixed `sleep(1500)` in a take used to be
 * exactly 1500ms in every clip; this is the same beat with a person's
 * variance on it, scaled by `PACE`.
 */
export function pause(ms: number, spread = 0.25): Promise<void> {
  if (isFast()) return Promise.resolve();
  return sleep(jitter(ms * PACE, spread));
}

/**
 * A scripted dwell between two things on screen -- "look at this for a
 * moment, then move on". The fixed `sleep(N)` calls in the page handlers are
 * this: waits with no condition behind them. `beat` gives them the same
 * variance and `PACE` scaling as `pause`, with a narrower spread so a
 * choreographed sequence keeps its shape.
 */
export function beat(ms: number): Promise<void> {
  if (isFast()) return Promise.resolve();
  return sleep(jitter(ms * PACE, 0.15));
}

/** QWERTY neighbours (same row and the rows above/below), lower case. */
const NEIGHBOURS: Record<string, string> = {
  q: 'wa', w: 'qeas', e: 'wrsd', r: 'etdf', t: 'ryfg', y: 'tugh', u: 'yihj', i: 'uojk', o: 'ipkl', p: 'ol',
  a: 'qwsz', s: 'awedxz', d: 'serfcx', f: 'drtgvc', g: 'ftyhbv', h: 'gyujnb', j: 'huikmn', k: 'jiolm', l: 'kop',
  z: 'asx', x: 'zsdc', c: 'xdfv', v: 'cfgb', b: 'vghn', n: 'bhjm', m: 'njk',
};

export interface TypoPlan {
  /** Index in the text of the letter that is mistyped. */
  index: number;
  /** The neighbouring key typed instead (same case). */
  wrong: string;
}

/**
 * About one prompt in three gets exactly one typo: a QWERTY neighbour for a
 * letter, never in the first or last two characters, never on a space or
 * punctuation, never inside a URL- or code-like token. Drawn from the take's
 * seed, so the same take makes the same slip. `TYPO_TEST=1` forces one (testing).
 */
export function planTypo(text: string): TypoPlan | null {
  const roll = next();
  const pick = next();
  const key = next();
  if (!(roll < 1 / 3 || process.env.TYPO_TEST === '1')) return null;
  const candidates: number[] = [];
  const re = /\S+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const tok = m[0];
    // URL / code-ish: anything with a slash, dot inside, @, colon, brackets, underscores, digits, quotes...
    if (/[\/@:_<>{}()\[\]=`$#%&*+|\\~"]|\w\.\w|\d/.test(tok)) continue;
    for (let i = 0; i < tok.length; i++) {
      const at = m.index + i;
      if (at < 2 || at >= text.length - 2) continue;
      if (/[A-Za-z]/.test(tok[i]) && NEIGHBOURS[tok[i].toLowerCase()]) candidates.push(at);
    }
  }
  if (!candidates.length) return null;
  const index = candidates[Math.floor(pick * candidates.length)];
  const ch = text[index];
  const opts = NEIGHBOURS[ch.toLowerCase()];
  const w = opts[Math.floor(key * opts.length)];
  return { index, wrong: ch === ch.toUpperCase() ? w.toUpperCase() : w };
}

export interface TypeRhythm {
  /** Mean per-character delay. Ordinary typing sits around 60-90ms. */
  charDelayMs?: number;
  /** How far each keystroke strays from the mean, 0-1. */
  jitter?: number;
  /** Chance, per space, of pausing as if thinking. */
  thinkChance?: number;
}

/**
 * The delay to leave *after* typing `ch`, given a person's rhythm.
 *
 * Shared by the chat composer and the terminal preamble, so all
 * three type like the same person: jittered keystrokes, a longer beat after
 * punctuation and line breaks, and the occasional mid-sentence pause.
 */
export function keystrokeDelay(ch: string, opts: TypeRhythm = {}): number {
  if (isFast()) return 0;
  const { charDelayMs = 45, jitter: spread = 0.55, thinkChance = 0.05 } = opts; // faster typist (was 62 ms/char, 7% thinking pauses)
  let delay = charDelayMs * (1 + (next() * 2 - 1) * spread);
  if (ch === ' ' && next() < thinkChance) delay += 240 + next() * 420;
  if ('.,:—-?!'.includes(ch)) delay += 120 + next() * 170;
  if (ch === '\n') delay += 300 + next() * 260;
  return Math.max(18, delay);
}

/**
 * Types into whatever has focus, one key at a time, at a human rhythm.
 *
 * Replaces `page.keyboard.type(text, { delay: 35 })`, which is 35ms between
 * every key with no variation — the most machine-like thing a chat clip can
 * show, and it was in every one.
 */
export async function humanType(
  page: Page,
  text: string,
  opts: TypeRhythm & { typo?: TypoPlan | null; onTypo?: () => void } = {},
): Promise<void> {
  if (isFast()) return page.keyboard.type(text);
  let i = 0;
  for (const ch of text) {
    if (opts.typo && opts.typo.index === i) {
      // Wrong key, a beat to notice it, Backspace, then the right one.
      opts.onTypo?.();
      await page.keyboard.type(opts.typo.wrong);
      await sleep(150 + next() * 150);
      await page.keyboard.press('Backspace');
      await sleep(40 + next() * 50);
    }
    await page.keyboard.type(ch);
    await sleep(keystrokeDelay(ch, opts));
    i++;
  }
}
