#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
D=$HOME/dev/build/vai/openbot-source
mkdir -p "$D"/{tmp,cache,source,bin} "$1"
out=$(cd "$1" && pwd)
export TMPDIR=$D/tmp BUN_INSTALL_CACHE_DIR=$D/cache npm_config_cache=$D/npm
case $(uname -m) in
  x86_64) arch=x64;;
  aarch64) arch=aarch64;;
  *) exit 2;;
esac
test -x "$D/bin/bun" || {
  npm install --prefix "$D/tools" --ignore-scripts --no-audit --no-fund "@oven/bun-linux-$arch@1.4.5"
  ln -sf "$D/tools/node_modules/@oven/bun-linux-$arch/bin/bun" "$D/bin/bun"
}
export PATH="$D/bin:$PATH"
rsync -a --delete --exclude node_modules --exclude .git upstream/openbot/ "$D/source/"
cp workspace/* "$D/source/app/"
cd "$D/source"
bun install --frozen-lockfile --ignore-scripts
bun run generate:app-config
cd app
bun x vite build --config vivi.config.ts
cp dist/vivi.js dist/vivi.css "$out/"
