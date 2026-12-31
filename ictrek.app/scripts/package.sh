#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
v=${PACKAGE_VERSION:?}
[[ $v == "$(cat VERSION)" && "$v" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
mkdir -p dist
out=$PWD/dist/vivibot_${v}_pull.tar
tmp=$(mktemp -d "${RUNNER_TEMP:-$HOME/dev/build/vivibot}/space.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
resolve() {
 python3 scripts/record_image.py --resolve --sheet "$1" --component vivibot --repository swr.cn-southwest-2.myhuaweicloud.com/ictrek/vivibot
}
amd=$(resolve AMD_with_cuda)
arm=$(resolve ARM_without_cuda)
[[ $amd == *:amd_* && $arm == *:arm_* ]]
echo "$amd"; echo "$arm"
mkdir "$tmp/root"
printf 'VIVIBOT_AMD_IMAGE=%s\nVIVIBOT_ARM_IMAGE=%s\n' "$amd" "$arm" >"$tmp/root/.env"
python3 - "$tmp/root" "$v" <<'PY'
from pathlib import Path
import hashlib,sys,yaml,re
sys.path.insert(0,'scripts')
from verified_release import verified_release
scheduler=verified_release('com.ictrek.v-scheduler','ictrektech/V-Scheduler')
tag=scheduler['tag_name']
if not re.fullmatch(r'v[0-9]+[.][0-9]+[.][0-9]+',tag) or scheduler['version']!=tag[1:]:
 raise ValueError('Invalid published V-Scheduler dependency')
requirement='>='+tag[1:]
print('Optional dependency com.ictrek.v-scheduler',tag,requirement)
root=Path(sys.argv[1])
env=dict(l.split('=',1) for l in (root/'.env').read_text().splitlines())
for p in Path('src').rglob('*'):
 if not p.is_file():continue
 dest=root/p.relative_to('src')
 dest.parent.mkdir(parents=True,exist_ok=True)
 content=p.read_bytes()
 if p.suffix!='.png':
  s=content.decode().replace('__APP_VERSION__',sys.argv[2])
  s=s.replace('__SCHEDULER_RANGE__',requirement)
  for k,v in env.items():s=s.replace('${'+k+'}',v)
  assert not re.search(r'__[A-Z_]+__|\$\{\w+_IMAGE\}',s),p
  content=s.encode()
 dest.write_bytes(content)
load=lambda p:yaml.safe_load((root/p).read_text())
m=load('manifest.yml')
assert m['dependencies']['apps']==[dict(id='com.ictrek.v-scheduler',version=requirement,optional=True)]
assert all((root/f).is_file() for f in [m['icon'],'README.en.md','README.zh-CN.md','configs.yml','.env'])
assert all(re.match(r'^[^/]+\.[^/]+/.+:.+',v) for v in env.values())
c=load('docker-compose.yml')
assert c['networks']['vos_default']['external']
for v in c['services'].values():
 assert v['image'] in env.values() and v['networks']['vos_default']['aliases']==['vivibot-backend']
page,=load('routers.yml')['routers']
assert page['id']=='vivibot' and page['kind']=='page' and page['entry-point'] and page['iframe-src']=='/app/'+m['id']+'/'
PY
tar -C "$tmp/root" -czf "$tmp/app.tar.gz" .env manifest.yml docker-compose.yml configs.yml routers.yml icon.png README.en.md README.zh-CN.md
python3 scripts/check_offline.py "$tmp/app.tar.gz"
tar -C "$tmp" -cf "$out" app.tar.gz
[[ $(tar tf "$out") == app.tar.gz ]]
