"""Build or verify the two-file, immutable-by-version WorkBuddy lesson artifact."""

import argparse
import hashlib
import io
import json
from pathlib import Path
import stat
import sys
import zipfile


ROOT = Path(__file__).resolve().parents[1]
SKILL = "workbuddy-automation"
VERSION = "1.0.0"
FILES = ("SKILL.md", "references/weekly-brief.md")
FILENAME = f"{SKILL}-{VERSION}.zip"


def release(source):
    if source.is_symlink() or source.resolve() != source.absolute():
        raise ValueError("Refusing a symlink in the source path")
    entries = list(source.rglob("*"))
    if any(p.is_symlink() for p in entries):
        raise ValueError("Refusing a symlink inside the skill")
    if {p.relative_to(source).as_posix() for p in entries} != {*FILES, "references"}:
        raise ValueError("The skill must contain only the release allowlist")
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", compression=zipfile.ZIP_STORED) as archive:
        for member in FILES:
            source_file = source / member
            if not source_file.is_file():
                raise ValueError(f"Not a regular source file: {member}")
            info = zipfile.ZipInfo(member, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | 0o644) << 16
            # STORE intentionally: bytes must not depend on zlib or compression settings.
            archive.writestr(info, source_file.read_bytes())
    blob = data.getvalue()
    manifest = {
        "id": SKILL,
        "version": VERSION,
        "filename": FILENAME,
        "sha256": hashlib.sha256(blob).hexdigest(),
        "sizeBytes": len(blob),
        "files": list(FILES),
    }
    return {FILENAME: blob, "release.json": (json.dumps(manifest, indent=2) + "\n").encode()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--write", action="store_true", help="Generate release artifacts.")
    modes.add_argument("--check", action="store_true", help="Check exact reproducibility.")
    args = parser.parse_args()
    dest = ROOT / "skill-releases" / SKILL / VERSION
    outputs = release(ROOT / "skills" / SKILL)
    if args.write:
        dest.mkdir(parents=True, exist_ok=True)
    for filename, content in outputs.items():
        target = dest / filename
        if target.is_symlink() or target.resolve() != target.absolute():
            sys.exit(f"Refusing symlinked output path: {target}")
        if args.write:
            target.write_bytes(content)
        elif not target.is_file() or target.read_bytes() != content:
            sys.exit(f"Release artifact missing or different: {target}")
    print(f"{SKILL} {VERSION}: {len(FILES)} files, sha256={hashlib.sha256(outputs[FILENAME]).hexdigest()}")


if __name__ == "__main__":
    main()
