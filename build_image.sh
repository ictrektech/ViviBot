#!/usr/bin/env bash
# VAI build notification (managed by vai/apps/tools/build-notify)
if [[ "${BASH_SOURCE[0]}" == "$0" && -z "${GITHUB_ACTIONS:-}${VAI_BUILD_ACTIVE:-}" ]]; then
  _vai_notify="$(dirname "${BASH_SOURCE[0]}")/.github/vai_notify.py"
  case " $* " in
    *" --help "*|*" -h "*|*" --list "*|*" --dry-run "*|*" --no-feishu "*) ;;
    *) if [[ -f "$_vai_notify" ]] && command -v python3 >/dev/null; then
         exec python3 -I "$_vai_notify" "$BASH" "$0" "$@"
       fi ;;
  esac
  unset _vai_notify
fi
# End VAI build notification
set -euo pipefail
cd "$(dirname "$0")"
[[ $# == 4 && $1 == --sheet && $3 == --images && $4 == vivibot ]] || { echo "Usage: $0 --sheet AMD_with_cuda|ARM_without_cuda --images vivibot"; exit 2; }
case "$2:$(uname -m)" in
 AMD_with_cuda:x86_64) arch=amd64; prefix=amd;;
 ARM_without_cuda:aarch64) arch=arm64; prefix=arm;;
 *) exit 2;;
esac
D=$HOME/dev/build/vivibot
mkdir -p "$D/context" "$D/tmp"
export TMPDIR=$D/tmp
mkdir -p "$D/context/desktop"
cp desktop/{mcp.mjs,apps.mjs,butler.mjs,directory.mjs,controller.mjs,models.mjs,providers.mjs,chat.css,mascot.png,seal.png,picker.css,interface.js,conversation-picker.js,openbot-sidebar.js,OpenBot-LICENSE.txt} "$D/context/desktop/"
cp Dockerfile "$D/context/"
rsync -a --delete server/ "$D/context/server/"
bash scripts/build-workspace.sh "$D/context/server"
repo=swr.cn-southwest-2.myhuaweicloud.com/ictrek/vivibot
tag=${prefix}_$(date +%Y%m%d)_$(cd "$D/context" && find . -type f -print0|sort -z|xargs -0 sha256sum|sha256sum|cut -c1-10)
docker buildx build --load --provenance=false --sbom=false --platform linux/$arch -t "$repo:$tag" "$D/context"
cid=$(docker run -d --network none --tmpfs /data --read-only --cap-drop ALL "$repo:$tag")
trap 'docker rm -f "$cid" >/dev/null' EXIT
for i in {1..30}; do
  if docker exec "$cid" node -e "fetch('http://127.0.0.1:8080/app/com.ictrek.vivibot/health').then(r=>process.exit(r.ok?0:1))" 2>/dev/null; then break; fi
  [[ $i -lt 30 ]] || exit 1
  sleep 1
done
docker restart "$cid" >/dev/null
for i in {1..30}; do
  if docker exec "$cid" node -e "fetch('http://127.0.0.1:8080/app/com.ictrek.vivibot/health').then(r=>process.exit(r.ok?0:1))" 2>/dev/null; then break; fi
  [[ $i -lt 30 ]] || exit 1
  sleep 1
done
docker push "$repo:$tag"
docker manifest inspect "$repo:$tag" >/dev/null
python3 ictrek.app/scripts/record_image.py --sheet "$2" --component vivibot --repository "$repo" --tag "$tag"
