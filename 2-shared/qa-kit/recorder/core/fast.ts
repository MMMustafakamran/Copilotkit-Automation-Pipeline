
// Fast mode (probe): no video, no doc/IDE, no human pacing. The page's own action still
// runs, so its checkpoint() calls decide the result. One flag for the whole process.
let fast = false;

export function setFast(on: boolean): void {
  fast = on;
}

export function isFast(): boolean {
  return fast;
}
