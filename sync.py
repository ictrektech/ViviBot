"""Copy the self-contained Electron resources into independently built apps."""
from pathlib import Path
import argparse
from shutil import copyfile
p = argparse.ArgumentParser()
p.add_argument('destination', type=Path)
p.add_argument('--check',action='store_true')
args=p.parse_args()
for src in (Path(__file__).parent/'desktop').iterdir():
    if not src.is_file(): continue
    dest=args.destination/src.name
    if args.check:
        if src.read_bytes()!=dest.read_bytes(): raise SystemExit(f'Stale file: {dest}')
    else:
        dest.parent.mkdir(exist_ok=True,parents=True)
        copyfile(src,dest)
