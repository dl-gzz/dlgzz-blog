"""Run with python3 tests/test_workbuddy_skill_artifact.py (stdlib only)."""

from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import runpy
import shutil
import stat
import tempfile
import unittest
import zipfile


ROOT = Path(__file__).resolve().parents[1]
build = runpy.run_path(str(ROOT / "scripts" / "package-workbuddy-automation.py"))["release"]
SOURCE = ROOT / "skills" / "workbuddy-automation"
DEST = ROOT / "skill-releases" / "workbuddy-automation" / "1.0.0"


class SkillArtifactTest(unittest.TestCase):
    def test_checked_in_artifacts_match_independent_source_rebuild(self):
        with tempfile.TemporaryDirectory() as tmp:
            copy = Path(tmp).resolve() / SOURCE.name
            shutil.copytree(SOURCE, copy)
            for p in copy.rglob("*.md"):
                p.chmod(0o700)
                os.utime(p, (1234567890, 1234567890))
            outputs = build(copy)
        self.assertEqual(set(outputs), {p.name for p in DEST.iterdir()})
        for name, data in outputs.items():
            self.assertEqual((DEST / name).read_bytes(), data)

    def test_archive_only_contains_expected_readable_docs_without_execution_bits(self):
        manifest = json.loads((DEST / "release.json").read_text())
        blob = (DEST / manifest["filename"]).read_bytes()
        self.assertEqual(manifest["sha256"], sha256(blob).hexdigest())
        self.assertEqual(manifest["sizeBytes"], len(blob))
        with zipfile.ZipFile(BytesIO(blob)) as archive:
            self.assertEqual(archive.namelist(), ["SKILL.md", "references/weekly-brief.md"])
            self.assertEqual(archive.namelist(), manifest["files"])
            self.assertIsNone(archive.testzip())
            for info in archive.infolist():
                self.assertEqual(info.external_attr >> 16, stat.S_IFREG | 0o644)
                self.assertEqual(archive.read(info), (SOURCE / info.filename).read_bytes())

    def test_unexpected_files_and_symlinks_are_not_distributed(self):
        with tempfile.TemporaryDirectory() as tmp:
            copy = Path(tmp).resolve() / SOURCE.name
            shutil.copytree(SOURCE, copy)
            extra = copy / "stray.txt"
            extra.touch()
            with self.assertRaises(ValueError):
                build(copy)
            extra.unlink()
            original = copy / "SKILL.md"
            original.rename(extra)
            original.symlink_to(extra)
            with self.assertRaisesRegex(ValueError, "symlink"):
                build(copy)


if __name__ == "__main__":
    unittest.main()
