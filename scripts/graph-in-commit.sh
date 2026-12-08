#!/bin/sh
# The Graph workflow rebuilds graphify-out/ on main, so a commit does not
# carry it. A merge commit may: it must hold the merged commit's copy, byte for byte.
if git rev-parse -q --verify MERGE_HEAD >/dev/null 2>&1; then
  mb=$(git merge-base HEAD MERGE_HEAD)
  if [ -n "$mb" ] && ! git diff --quiet "$mb" MERGE_HEAD -- graphify-out; then
    if git diff --cached --quiet MERGE_HEAD -- graphify-out; then
      exit 0
    fi
    printf '%s\n' "This merge changes graphify-out/ beyond the merged commit's copy. Run: git checkout MERGE_HEAD -- graphify-out" >&2
    exit 1
  fi
  if git diff --cached --quiet HEAD -- graphify-out; then
    exit 0
  fi
  printf '%s\n' "This merge changes graphify-out/ beyond HEAD's copy. Run: git checkout HEAD -- graphify-out" >&2
  exit 1
fi

if [ -z "$(git diff --cached --name-only -- graphify-out)" ]; then
  exit 0
fi

printf '%s\n' "CI rebuilds graphify-out/ on main, so a commit does not carry it. Run: git restore --staged --worktree -- graphify-out" >&2
exit 1
