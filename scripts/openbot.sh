#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
url=https://github.com/CopilotKit/OpenBot.git
prefix=upstream/openbot
lock=upstream/openbot.lock
read -r old tree < "$lock"
verify() {
  local index
  index=$(git write-tree)
  [[ $(git rev-parse "$index:$prefix") == "$tree" ]] || { echo 'OpenBot snapshot differs from lock' >&2; exit 1; }
  git diff --quiet -- "$prefix" "$lock" || { echo 'Unstaged upstream changes' >&2; exit 1; }
  [[ -z $(git ls-tree -r "$index:$prefix" | awk '$1=="160000" {print $1}') ]] || { echo 'Nested submodule rejected' >&2; exit 1; }
  echo "Verified $url $old ($tree)"
}
verify
case "${1:-check}" in
  verify) exit 0 ;;
  check)
    latest=$(git ls-remote --exit-code "$url" refs/heads/main | cut -f1)
    if [[ "$latest" != "$old" ]]; then
      echo "Review https://github.com/CopilotKit/OpenBot/compare/$old...$latest"
      echo "After review: bash scripts/openbot.sh update $latest"
      exit 2
    fi ;;
  update)
    next=${2:-}
    [[ "$next" =~ ^[0-9a-f]{40}$ ]] || { echo 'Supply a full reviewed commit SHA' >&2; exit 1; }
    [[ -z $(git status --porcelain --ignored -- "$prefix" "$lock") ]] || { echo 'Clean snapshot and lock required' >&2; exit 1; }
    git fetch --no-tags --depth=1 "$url" "$next"
    [[ $(git rev-parse 'FETCH_HEAD^{commit}') == "$next" ]]
    newtree=$(git rev-parse "$next^{tree}")
    [[ "$tree" != "$newtree" ]] || { echo 'Source unchanged'; exit 0; }
    [[ -z $(git ls-tree -r "$newtree" | awk '$1=="160000" {print $1}') ]] || { echo 'Nested submodule rejected' >&2; exit 1; }
    git diff --no-renames --binary --no-ext-diff --no-textconv "$tree" "$newtree" |
      git apply --index --directory="$prefix" --whitespace=nowarn
    old=$next
    tree=$newtree
    verify
    echo "$old $tree" > "$lock"
    git add "$lock"
    echo 'Review staged changes and run client compatibility tests before committing.' ;;
  *) echo 'Usage: bash scripts/openbot.sh verify|check|update <sha>' >&2; exit 1 ;;
esac
