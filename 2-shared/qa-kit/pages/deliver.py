"""Collect the clips a person has watched and approved into 3-output/<date>/deliver/ for upload by hand.

  python 2-shared/qa-kit/pages/deliver.py --date 2026-11-30 --from <run videos dir> [<dir> ...]
                                          --approved <clip> [<clip> ...] | --approved-file <file> [--apply]

Clips are reviewed by a person, never by a script or an agent. This tool does not judge a clip: it copies
the ones the reviewer names (clip ids on the command line, or one per line in a file) and refuses any
that cannot be delivered:
  - its page is not reachable, is excluded, or is not ✅ in assignment.json (default: every 1-frameworks/*/*/assignment.json);
  - `<clip>.webm` (or `.mp4`) is not in one of the --from dirs (not searched recursively; the first dir wins);
  - the take is listed as failed in that dir's RECORD_RESULTS.json.

Dry run by default (prints the plan). --apply copies the files and writes deliver/manifest.json.
"""
import argparse, glob, hashlib, json, os, shutil, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import WS, load, iter_links


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def failed_in(d, clip):
    """True when the recorder reported this take as failed."""
    rr = os.path.join(d, 'RECORD_RESULTS.json')
    if os.path.exists(rr):
        for r in json.load(open(rr, encoding='utf8')).get('results', []):
            if os.path.splitext(r.get('filename') or '')[0] == clip and not r.get('success'):
                return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--date', required=True)
    ap.add_argument('--from', dest='dirs', nargs='+', required=True)
    ap.add_argument('--assignment', nargs='*', default=[])
    ap.add_argument('--approved', nargs='*', default=[], help='clip ids the reviewer approved')
    ap.add_argument('--approved-file', help='a text file with one approved clip id per line')
    ap.add_argument('--apply', action='store_true')
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding='utf8')

    paths = args.assignment or sorted(glob.glob(os.path.join(WS, '1-frameworks', '*', '*', 'assignment.json')))
    approved = set(args.approved)
    if args.approved_file:
        approved |= {l.strip() for l in open(args.approved_file, encoding='utf8') if l.strip() and not l.startswith('#')}
    if not approved:
        ap.error('name the clips a person approved: --approved <clip> ... or --approved-file <file>')
    dest = os.path.join(WS, '3-output', args.date, 'deliver')
    entries = []
    for path in paths:
        a = load(path)
        for p, l in iter_links(a, visible_only=True):
            clip = l.get('clip')
            if not clip:
                continue
            src = next((os.path.join(d, clip + x) for d in args.dirs for x in ('.webm', '.mp4') if os.path.exists(os.path.join(d, clip + x))), None)
            if clip not in approved:
                continue
            why = None
            if p['status'] != '✅':
                why = f"page status {p['status']}: not delivered"
            elif not src:
                why = 'not in the --from dirs'
            elif failed_in(os.path.dirname(src), clip):
                why = 'the take failed'
            entries.append({'clip': clip, 'repo': a.get('repo'), 'page': p['id'], 'deliver': why is None, 'held': why,
                            'file': os.path.basename(src) if src else None,
                            'sha256': sha256(src) if src and why is None else None, '_src': src})

    todo = [e for e in entries if e['deliver']]
    for e in entries:
        print(f"  {'DELIVER' if e['deliver'] else 'refused'} {e['clip']}" + ('' if e['deliver'] else f"  ({e['held']})"))
    for c in sorted(approved - {e['clip'] for e in entries}):
        print(f"  refused {c}  (no such clip in assignment.json)")
    print(f"{len(todo)} to deliver of {len(approved)} approved")
    if args.apply:
        os.makedirs(dest, exist_ok=True)
        for e in todo:
            shutil.copy2(e['_src'], os.path.join(dest, e['file']))
        manifest = {'date': args.date, 'from': args.dirs,
                    'clips': [{k: v for k, v in e.items() if k != '_src'} for e in entries if e['file']]}
        with open(os.path.join(dest, 'manifest.json'), 'w', encoding='utf8', newline='\n') as f:
            json.dump(manifest, f, ensure_ascii=False, indent=1)
        print(f"copied {len(todo)} clip(s) to {os.path.relpath(dest, WS)}")
    else:
        print('dry run: nothing copied (add --apply)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
