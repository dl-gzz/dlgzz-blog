"""Package only the sanitized fork as a deterministic offline project, never a Skill."""
import argparse
import hashlib
import io
from pathlib import Path
import subprocess
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--write', action='store_true', help='Write instead of checking.')
args = parser.parse_args()
with tempfile.TemporaryDirectory() as tmp:
    cli = Path(tmp, 'quote.mjs')
    version = subprocess.check_output([
        'node', '--import', 'tsx', '-e',
        "require('fs').writeFileSync(process.argv[1], require('./src/lib/quote-local/package.ts').quotePackage().cli);"
        "console.log(require('./src/lib/quote-local/spec.ts').version)", str(cli)
    ], cwd=root, text=True).strip()
    project = Path(tmp, 'onework-quote')
    subprocess.run(['node', cli, 'fork', project], check=True, stdout=subprocess.DEVNULL)
    data = io.BytesIO()
    with zipfile.ZipFile(data, 'w') as archive:
        for p in sorted(project.rglob('*')):
            if p.is_symlink():
                raise ValueError('Unexpected symlink')
            if p.is_file():
                name = p.relative_to(tmp).as_posix()
                info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = 0o100644 << 16
                archive.writestr(info, p.read_bytes())
    blob = data.getvalue()
    dest = root / 'skill-releases' / 'onework-quote' / version / f'onework-quote-{version}.zip'
    if args.write:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(blob)
    if dest.read_bytes() != blob:
        raise SystemExit('Rebuild with --write before release')
    print(dest.name, len(blob), hashlib.sha256(blob).hexdigest())
