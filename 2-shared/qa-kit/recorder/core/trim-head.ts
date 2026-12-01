/**
 * Cuts the dead head off a saved take.
 *
 * A take used to open on a still doc page for ~6 s (navigation, a second
 * navigation, waiting for the content) before the cursor first moved. After
 * the clip is saved, the video is cut to start ~1 s before that first move,
 */
import { execFileSync } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';

const LEAD_S = 1.0;
const MIN_CUT_S = 0.4;




/**
 * @param webm the saved clip
 * @param firstMoveS seconds from video start to the first cursor move (null: unknown, no trim)
 * @returns seconds cut (0 when nothing was cut)
 */
/** Seconds trimHead will cut for this first move (0: none). */
export function headCutS(firstMoveS: number | null): number {
  if (firstMoveS == null || !Number.isFinite(firstMoveS)) return 0;
  const cut = Math.round((firstMoveS - LEAD_S) * 100) / 100;
  return cut < MIN_CUT_S ? 0 : cut;
}

export function trimClipHead(webm: string, firstMoveS: number | null): number {
  const cut = headCutS(firstMoveS);
  if (!cut || firstMoveS == null) return 0;
  const tmp = webm.replace(/\.webm$/, '.trim.webm');
  try {
    // Re-encoded (VP8, like the recorder's own output): a stream copy can only
    // start on a keyframe, and Playwright's webm has few of them.
    execFileSync(
      'ffmpeg',
      ['-y', '-v', 'error', '-ss', cut.toFixed(2), '-i', webm, '-an', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-crf', '8', '-b:v', '8M', tmp],
      { stdio: 'ignore', timeout: 600_000 },
    );
    if (!existsSync(tmp)) throw new Error('ffmpeg wrote nothing');
    rmSync(webm, { force: true });
    renameSync(tmp, webm);
    console.log(`   ✂️  Trimmed ${cut.toFixed(1)}s of still head (first cursor move at ${firstMoveS.toFixed(1)}s).`);
    return cut;
  } catch (e) {
    rmSync(tmp, { force: true });
    console.warn(`   Trim note: head not trimmed, clip kept as recorded (${e instanceof Error ? e.message : e})`);
    return 0;
  }
}

/** AUTORECORD_CODEC=h264: encode the clip once (head cut included) to .mp4 and drop the .webm. */
export function h264Enabled(): boolean {
  return (process.env.AUTORECORD_CODEC || '').toLowerCase() === 'h264';
}

export function encodeClipH264(webm: string, firstMoveS: number | null): string {
  const cut = headCutS(firstMoveS);
  const mp4 = webm.replace(/\.webm$/, '.mp4');
  const args = ['-y', '-v', 'error', ...(cut ? ['-ss', cut.toFixed(2)] : []), '-i', webm, '-an', '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4];
  try {
    execFileSync('ffmpeg', args, { stdio: 'ignore', timeout: 1_200_000 });
    if (!existsSync(mp4)) throw new Error('ffmpeg wrote nothing');
    rmSync(webm, { force: true });
    if (cut) console.log(`   ✂️  Trimmed ${cut.toFixed(1)}s of still head (H.264).`);
    return mp4;
  } catch (e) {
    rmSync(mp4, { force: true });
    console.warn(`   H.264 note: clip kept as .webm (${e instanceof Error ? e.message : e})`);
    return webm;
  }
}
