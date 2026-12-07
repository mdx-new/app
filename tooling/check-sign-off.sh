#!/bin/sh
# Fails if any commit between $1 and $2 has no "Signed-off-by" line. Merge commits are
# skipped. Used by CI; run it yourself with: sh tooling/check-sign-off.sh main HEAD
set -eu
base=${1:?usage: check-sign-off.sh <base> <head>}
head=${2:?usage: check-sign-off.sh <base> <head>}

commits=$(git rev-list --no-merges "$base..$head")
missing=0
for commit in $commits; do
  if [ -z "$(git log -1 --format='%(trailers:key=Signed-off-by)' "$commit")" ]; then
    echo "No Signed-off-by: $(git log -1 --format='%h %s' "$commit")"
    missing=1
  fi
done

if [ "$missing" -eq 1 ]; then
  echo
  echo "Add it with: git rebase --signoff $base"
  exit 1
fi
echo "Every commit is signed off."
