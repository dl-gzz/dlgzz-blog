"""Isolated simulation of the WorkBuddy client, never writes user skills."""
import io, sys, zipfile, stat, tempfile
from pathlib import Path

data=sys.stdin.buffer.read()
with zipfile.ZipFile(io.BytesIO(data)) as z:
    entry, = z.infolist()
    assert entry.filename == 'onework-xiaozhao/SKILL.md'
    assert stat.S_ISREG(entry.external_attr >> 16)
    body=z.read(entry)
    assert b'name: onework-xiaozhao' in body
with tempfile.TemporaryDirectory() as d:
    target=Path(d)/'onework-xiaozhao'
    file=target/'SKILL.md'
    def install():
        if target.is_symlink(): return 'conflict'
        try: target.mkdir()
        except FileExistsError:
            if target.is_dir() and list(target.iterdir())==[file] and not file.is_symlink() and file.is_file() and file.read_bytes()==body: return 'reuse'
            return 'conflict'
        with file.open('xb') as f: f.write(body)
        assert file.read_bytes()==body
        return 'installed'
    assert install()=='installed'
    assert install()=='reuse'
    file.write_bytes(b'keep')
    assert install()=='conflict' and file.read_bytes()==b'keep'
    file.unlink()
    file.symlink_to(target)
    assert install()=='conflict'
print('isolated ZIP install, reuse, conflict and link checks passed')
