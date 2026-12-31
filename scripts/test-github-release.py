import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

spec = importlib.util.spec_from_file_location('release', Path(__file__).parents[1]/'deploy/poll-github-release.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
SHA = 'a'*40
class DeploySafety(unittest.TestCase):
    def test_raw_timeout_uses_verified_blob_or_stops(self):
        for result in (b'new', b'bad', None):
            with self.subTest(result=result), tempfile.TemporaryDirectory() as d:
                tmp = Path(d)
                base = tmp/'base'
                base.mkdir()
                (tmp/'ref').write_bytes(b'new')
                oid = m.blob_hash(tmp/'ref')
                expected = {'logo.png': dict(size=3, sha=oid, mode='100644')}
                def fetch(args, **kwargs):
                    if 'raw.githubusercontent.com' in args[-1]:
                        Path(args[-2]).write_bytes(b'partial')
                        raise m.subprocess.CalledProcessError(28, args)
                    self.assertEqual(args[-1], f'{m.API}/git/blobs/{oid}')
                    self.assertIn('Accept: application/vnd.github.raw+json', args)
                    if result is None:
                        raise m.subprocess.TimeoutExpired(args, 110)
                    Path(args[-2]).write_bytes(result)
                with patch.object(m,'run',side_effect=fetch):
                    if result == b'new':
                        m.verify_source(m.incremental_source(tmp,SHA,base,expected),SHA,expected)
                    else:
                        with self.assertRaises(ValueError if result else m.subprocess.TimeoutExpired):
                            m.incremental_source(tmp,SHA,base,expected)

    def test_rebuild_exact_tree_without_deleted_or_stale_files(self):
        with tempfile.TemporaryDirectory() as d:
            tmp = Path(d)
            base = tmp / 'base'
            base.mkdir()
            for name in ('same','removed','changed'):
                (base / name).write_bytes(b'old')
            (tmp / 'new').write_bytes(b'new')
            expected = {k: dict(size=3, sha=m.blob_hash(base/'same' if k=='same' else tmp/'new'), mode='100644')
                        for k in ('same','changed','app/[route]/index.ts')}
            fetched = []
            def fetch(args, **kwargs):
                fetched.append(args[-1])
                Path(args[-2]).write_bytes(b'new')
            with patch.object(m, 'run', side_effect=fetch):
                target = m.incremental_source(tmp, SHA, base, expected)
            m.verify_source(target, SHA, expected)
            self.assertEqual(len(fetched), 2)
            self.assertTrue(any('/app/%5Broute%5D/' in url for url in fetched))
            self.assertFalse((target / 'removed').exists())
            self.assertEqual((base / 'changed').read_bytes(), b'old')
            (target / 'same').write_bytes(b'bad')
            with self.assertRaises(ValueError):
                m.verify_source(target, SHA, expected)
            self.assertEqual((base / 'same').read_bytes(), b'old')

    def test_unsafe_paths_and_symlinks_are_rejected(self):
        for name, mode in (('../out', '100644'), ('/tmp/out','100644'), ('link','120000')):
            tree = [dict(path=name, type='blob', mode=mode, size=1)]
            with patch.object(m, 'fetch_json', return_value={'tree':tree}), self.assertRaises(ValueError):
                m.source_tree(SHA)

    def test_only_passing_production_push_is_accepted(self):
        good = dict(head_sha=SHA, head_branch='production', event='push', status='completed', conclusion='success')
        for delta in ({}, {'head_sha':'b'*40}, {'head_branch':'main'}, {'event':'pull_request'}, {'status':'queued'}, {'conclusion':'failure'}):
            with patch.object(m, 'fetch_json', return_value={'workflow_runs': [{**good, **delta}]}):
                self.assertEqual(m.checks_passed(SHA), not delta)
        with patch.object(m, 'fetch_json', return_value={'workflow_runs': []}):
            self.assertFalse(m.checks_passed(SHA))

    def test_gate_before_build_and_again_before_swap(self):
        for checks in ([False], [True, False]):
            calls, error, receipt = self.exercise([{'success':True,'commit':'old'}], checks=checks)
            self.assertIsNone(error)
            self.assertFalse(receipt)
            self.assertFalse(any('up' in c for c in calls))
            self.assertEqual(any('build' in c for c in calls), checks[0])

    def exercise(self, states, fail_build=False, fail_cleanup=False, checks=(True,True)):
        calls=[]
        def run(args, **kw):
            calls.append(args)
            if fail_cleanup and 'prune' in args:
                raise RuntimeError('fixture cleanup failed')
            if fail_build and args[-2:] == ['build','app']:
                raise RuntimeError('fixture build failed')
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); (root/'releases'/SHA).mkdir(parents=True)
            with patch.object(m,'checks_passed',side_effect=checks), patch.object(m,'verify_source'), patch.object(m,'ROOT',root), patch.object(m,'fetch_json',return_value={'sha':SHA}), patch.object(m,'health',side_effect=states), patch.object(m,'run',side_effect=run), patch.object(m.subprocess,'run',return_value=SimpleNamespace(stdout='sha256:'+'b'*64)), patch.object(m.shutil,'disk_usage',return_value=SimpleNamespace(free=10*1024**3)), patch.object(m.time,'sleep'):
                error=None
                try:m.main()
                except RuntimeError as e:error=str(e)
                return calls,error,(root/'last-deploy.json').exists()
    def test_cleanup_failure_keeps_healthy_release(self):
        calls,error,receipt=self.exercise([{'success':True,'commit':'old'},{'success':True,'commit':SHA}],fail_cleanup=True)
        self.assertIsNone(error); self.assertTrue(receipt)
        self.assertFalse(any(c[-1:] == ['deploy-app:latest'] for c in calls))
    def test_cleanup_only_after_health_and_preserves_volumes(self):
        calls,error,receipt=self.exercise([{'success':True,'commit':'old'},{'success':True,'commit':SHA}])
        self.assertEqual(calls[-1], ['sudo','docker','builder','prune','--force','--keep-storage','6GB'])
        calls,error,receipt=self.exercise([{'success':True,'commit':'old'}]+[{}]*36)
        self.assertFalse(any('prune' in c for c in calls))
    def test_already_healthy_does_not_rebuild(self):
        calls,error,receipt=self.exercise([{'success':True,'commit':SHA}]);self.assertEqual(calls,[]);self.assertIsNone(error)
    def test_failed_build_never_replaces_running_site(self):
        calls,error,receipt=self.exercise([{'success':True,'commit':'old'}],True);self.assertTrue(error);self.assertFalse(any('up' in c for c in calls));self.assertFalse(receipt)
    def test_unhealthy_new_revision_rolls_back(self):
        calls,error,receipt=self.exercise([{'success':True,'commit':'old'}]+[{}]*36);self.assertTrue(error);self.assertTrue(any(c[:3]==['sudo','docker','tag'] for c in calls));self.assertFalse(receipt)
    def test_receipt_only_after_exact_revision_health(self):
        calls,error,receipt=self.exercise([{'success':True,'commit':'old'},{'success':True,'commit':SHA}]);self.assertIsNone(error);self.assertTrue(receipt)
if __name__=='__main__':unittest.main()
