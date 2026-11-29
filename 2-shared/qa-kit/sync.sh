#!/usr/bin/env bash
# Vendor the shared QA tooling into one or more repos:
#
#   2-shared/qa-kit/sync.sh [--dry-run] [--force-core] [<repo-dir> ...]   (default: every repo in 1-frameworks/*/*)
#
# Mirrors, into <repo>/.qa/:
#   rules/          <- <workspace>/2-shared/rules/**/*.md (CORE, flows/, packs/, INDEX, PORTS)
#   recorder/ pages/ tools/   <- qa-kit/<same>
#   VERSION         <- qa-kit/VERSION + a content hash of everything copied
#
# Never copies secrets (*.env, keys), caches (__pycache__, *.pyc, node_modules, .cache) or out/ folders.
# .qa/ is managed: files there that no longer exist in the source are removed (listed as "-").
# Prints "+" added, "~" changed, "-" removed per file, then a summary. --dry-run changes nothing.
#
# Also writes <repo>/autorecorder/core/ as a generated copy of qa-kit/recorder/core/ (the ONE
# place core code is edited). Guarded: a repo core file is only replaced or removed when its
# content is the master's or the repo's own core/CORE_MANIFEST.json entry. Anything else is a local edit: that repo's
# core is left untouched, the files are reported, and the script exits 1. --force-core overrides.
set -euo pipefail

KIT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WS="$(cd "$KIT/../.." && pwd)"   # qa-kit lives in <ws>/2-shared/qa-kit
SHARED="$KIT/.."                  # rules/ sits next to qa-kit
PARTS=(recorder pages tools)

DRY=0
FORCE_CORE=0
REFUSED=()
REPOS=()
for a in "$@"; do
  case "$a" in
    --dry-run|-n) DRY=1 ;;
    --force-core) FORCE_CORE=1 ;;
    -h|--help) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "unknown option: $a" >&2; exit 2 ;;
    *) REPOS+=("$a") ;;
  esac
done
# No repo given: every repo in <workspace>/1-frameworks/<framework>/<ui>/.
if [ ${#REPOS[@]} -eq 0 ]; then
  for d in "$WS"/1-frameworks/*/*/; do { [ -e "$d/.git" ] || [ -f "$d/assignment.json" ]; } && REPOS+=("${d%/}"); done
fi
[ ${#REPOS[@]} -gt 0 ] || { echo "usage: $0 [--dry-run] [<repo-dir>...]  (default: every repo in 1-frameworks/*/*)" >&2; exit 2; }
[ -f "$KIT/VERSION" ] || { echo "missing $KIT/VERSION" >&2; exit 1; }

# Files generated from registry.json (REPOS.md, rules/PORTS.md, each repo's CLAUDE.md and daily.yml).
# Done first, so the PORTS.md that gets vendored below is the current one.
if [ $DRY = 0 ]; then
  PY="$(command -v python || command -v python3 || true)"
  if [ -n "$PY" ]; then "$PY" -X utf8 "$KIT/registry.py" gen; else echo "python not found: run 2-shared/qa-kit/registry.py gen yourself" >&2; fi
fi

# Paths (relative to a source part) that are never copied.
# recorder/core/ is not copied into .qa/: sync_core writes it to <repo>/autorecorder/core/ (one copy per repo).
excluded() {
  local p="$1" b
  b="$(basename "$p")"
  case "/$p/" in
    */out/*|*/recorder/core/*|*/__pycache__/*|*/node_modules/*|*/.cache/*|*/.git/*) return 0 ;;
  esac
  case "$b" in
    *.env|*.env.*|.env*|*key*.txt|*.pem|*.key) return 0 ;;
    *.pyc|.DS_Store|Thumbs.db) return 0 ;;
  esac
  return 1
}

# Emit "<dest-rel>\t<abs-src>" for every file to copy, sorted.
source_list() {
  local part f rel
  if [ -d "$SHARED/rules" ]; then
    find "$SHARED/rules" -type f -name '*.md' | while IFS= read -r f; do
      rel="rules/${f#"$SHARED/rules/"}"
      excluded "$rel" || printf '%s\t%s\n' "$rel" "$f"
    done
  fi
  for part in "${PARTS[@]}"; do
    [ -d "$KIT/$part" ] || continue
    find "$KIT/$part" -type f | while IFS= read -r f; do
      rel="$part/${f#"$KIT/$part/"}"
      excluded "$rel" || printf '%s\t%s\n' "$rel" "$f"
    done
  done | sort
}

LIST="$(source_list)"
HASH="$(printf '%s\n' "$LIST" | while IFS=$'\t' read -r rel src; do
          printf '%s  %s\n' "$(sha256sum "$src" | cut -c1-64)" "$rel"; done | sha256sum | cut -c1-16)"
NFILES="$(printf '%s\n' "$LIST" | grep -c . || true)"
VERSION_TEXT="$(head -n1 "$KIT/VERSION")
content $HASH ($NFILES files)
# Managed by qa-kit/sync.sh: do not edit files under .qa/ in this repo; change qa-kit and re-sync."

# LF-normalised sha256, first 16 hex chars (same as recorder/scripts/core-manifest.mjs).
h16() { tr -d '\r' < "$1" | sha256sum | cut -c1-16; }

# <repo>/autorecorder/core/ <- qa-kit/recorder/core/, guarded against local edits.
sync_core() {
  local R="$1" MC="$KIT/recorder/core" RC="$1/autorecorder/core" f rel h bad=() n=0
  [ -d "$R/autorecorder" ] && [ -d "$MC" ] || return 0
  echo "== $RC$([ $DRY = 1 ] && echo '  (dry run)')"
  local man="$RC/CORE_MANIFEST.json"
  # known-good "<hash>  <path>" lines: the repo's manifest + master
  local known
  known="$( { [ -f "$man" ] && sed -n 's/^ *"\([^"]*\)": *"\([0-9a-f]\{16\}\)".*/\2  \1/p' "$man";
              find "$MC" -type f | while IFS= read -r f; do printf '%s  %s\n' "$(h16 "$f")" "${f#"$MC/"}"; done; } )"
  if [ -d "$RC" ] && [ $FORCE_CORE = 0 ]; then
    while IFS= read -r f; do
      rel="${f#"$RC/"}"; [ "$rel" = CORE_MANIFEST.json ] && continue
      excluded "$rel" && continue
      h="$(h16 "$f")"
      printf '%s\n' "$known" | grep -qxF "$h  $rel" || bad+=("$rel")
    done < <(find "$RC" -type f)
  fi
  if [ ${#bad[@]} -gt 0 ]; then
    echo "  ! local edits, core NOT updated: ${bad[*]}"
    for f in "${bad[@]}"; do REFUSED+=("$R/autorecorder/core/$f"); done
    return 0
  fi
  while IFS= read -r f; do
    rel="${f#"$MC/"}"; excluded "$rel" && continue
    if [ ! -e "$RC/$rel" ]; then echo "  + $rel"
    elif ! cmp -s "$f" "$RC/$rel"; then echo "  ~ $rel"
    else continue; fi
    n=$((n+1)); [ $DRY = 1 ] || { mkdir -p "$(dirname "$RC/$rel")"; cp -p "$f" "$RC/$rel"; }
  done < <(find "$MC" -type f | sort)
  if [ -d "$RC" ]; then
    while IFS= read -r f; do
      rel="${f#"$RC/"}"
      [ -e "$MC/$rel" ] || { echo "  - $rel"; n=$((n+1)); [ $DRY = 1 ] || rm -f "$f"; }
    done < <(find "$RC" -type f)
    [ $DRY = 1 ] || find "$RC" -type d -empty -delete 2>/dev/null || true
  fi
  echo "  $n core file(s) $([ $DRY = 1 ] && echo 'would change' || echo changed)"
  TOTAL_CHANGES=$((TOTAL_CHANGES+n))
}

TOTAL_CHANGES=0
for repo in "${REPOS[@]}"; do
  if [ ! -d "$repo" ]; then echo "skip: $repo is not a directory" >&2; continue; fi
  R="$(cd "$repo" && pwd)"
  case "$R/" in "$KIT/"*) echo "skip: $R is inside qa-kit" >&2; continue ;; esac
  DEST="$R/.qa"
  echo "== $R/.qa$([ $DRY = 1 ] && echo '  (dry run)')"
  add=0; chg=0; del=0

  # add / change
  while IFS=$'\t' read -r rel src; do
    [ -n "$rel" ] || continue
    dst="$DEST/$rel"
    if [ ! -e "$dst" ]; then
      echo "  + $rel"; add=$((add+1))
    elif ! cmp -s "$src" "$dst"; then
      echo "  ~ $rel"; chg=$((chg+1))
    else
      continue
    fi
    if [ $DRY = 0 ]; then mkdir -p "$(dirname "$dst")"; cp -p "$src" "$dst"; fi
  done <<< "$LIST"

  # remove files in managed folders that are no longer in the source
  for part in rules "${PARTS[@]}"; do
    [ -d "$DEST/$part" ] || continue
    while IFS= read -r f; do
      rel="${f#"$DEST/"}"
      if ! printf '%s\n' "$LIST" | cut -f1 | grep -qxF "$rel"; then
        echo "  - $rel"; del=$((del+1))
        [ $DRY = 1 ] || rm -f "$f"
      fi
    done < <(find "$DEST/$part" -type f)
  done

  # VERSION stamp
  if [ ! -f "$DEST/VERSION" ] || [ "$(cat "$DEST/VERSION")" != "$VERSION_TEXT" ]; then
    echo "  ~ VERSION -> $(head -n1 "$KIT/VERSION"), content $HASH"; chg=$((chg+1))
    if [ $DRY = 0 ]; then mkdir -p "$DEST"; printf '%s\n' "$VERSION_TEXT" > "$DEST/VERSION"; fi
  fi
  [ $DRY = 1 ] || find "$DEST" -type d -empty -delete 2>/dev/null || true

  echo "  $add added, $chg changed, $del removed$([ $DRY = 1 ] && echo ' (nothing written)')"
  TOTAL_CHANGES=$((TOTAL_CHANGES+add+chg+del))
  sync_core "$R"
done

[ ${#REFUSED[@]} -eq 0 ] || {
  echo "core NOT updated (local edits in autorecorder/core/ that are not in qa-kit/recorder/core):" >&2
  printf '  %s\n' "${REFUSED[@]}" >&2
  echo "  Move each change into qa-kit/recorder/core (or the repo's config/ / actions/), then re-run;" >&2
  echo "  or pass --force-core to discard them." >&2
}
echo "qa-kit $(head -n1 "$KIT/VERSION"), content $HASH, $NFILES files; $TOTAL_CHANGES change(s) $([ $DRY = 1 ] && echo planned || echo applied)"
[ ${#REFUSED[@]} -eq 0 ]
