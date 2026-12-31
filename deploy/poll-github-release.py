#!/usr/bin/env python3
"""Deploy this public repository from GitHub's official API and codeload endpoints."""
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote
import hashlib
import gzip
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile
import time
import urllib.request

ROOT = Path(os.environ.get('DEPLOY_ROOT', '/opt/dlgzz'))
HEALTH = 'http://127.0.0.1:3000/api/health/build'
REPO = 'dl-gzz/dlgzz-blog'
BRANCH = 'production'
API = f'https://api.github.com/repos/{REPO}'


def fetch_json(url):
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'dlgzz-deploy', 'Accept': 'application/vnd.github+json', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
                if r.headers.get('Content-Encoding') == 'gzip': data = gzip.decompress(data)
                return json.loads(data)
        except Exception:
            if attempt == 2: raise
            time.sleep(2 * (attempt + 1))

def health():
    try:
        return fetch_json(HEALTH)
    except Exception:
        return {}

def run(args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)

def extract(archive, target, sha):
    with tarfile.open(archive, 'r:gz') as tar:
        members = tar.getmembers()
        if sum(m.size for m in members) > 1024**3:
            raise ValueError('Source archive too large')
        prefix = 'dlgzz-blog-' + sha
        for m in members:
            p = Path(m.name)
            if p.is_absolute() or '..' in p.parts or p.parts[0] != prefix or not (m.isfile() or m.isdir()):
                raise ValueError('Unexpected archive path or file type')
        tar.extractall(target, filter='data')
        return target / prefix

def checks_passed(sha):
    url = (f'{API}/actions/workflows/one-worker-os.yml/runs'
           f'?event=push&branch={BRANCH}&head_sha={sha}&per_page=1')
    runs = fetch_json(url)['workflow_runs']
    if not runs:
        return False
    check = runs[0]
    return (check['head_sha'] == sha and check['head_branch'] == BRANCH
            and check['event'] == 'push' and check['status'] == 'completed'
            and check['conclusion'] == 'success')


def download_source(tmp, sha):
    # One pinned archive avoids the API's per-file rate limit on large releases.
    archive = tmp / 'release.tar.gz'
    url = f'https://codeload.github.com/{REPO}/tar.gz/{sha}'
    run(['curl', '--fail', '--silent', '--show-error', '--max-time', '180',
         '--max-filesize', str(1024**3), '--output', str(archive), url], timeout=190)
    return extract(archive, tmp, sha)


def source_tree(sha):
    tree = fetch_json(f'{API}/git/trees/{sha}?recursive=1')
    if tree.get('truncated'):
        raise ValueError('Truncated Git tree')
    expected = {}
    for entry in tree['tree']:
        if entry['type'] == 'tree':
            continue
        name = entry['path']
        p = Path(name)
        if (entry['type'] != 'blob' or entry['mode'] not in ('100644', '100755')
                or not p.parts or p.is_absolute() or str(p) != name
                or '..' in p.parts or '.git' in p.parts or name in expected):
            raise ValueError('Unsafe source path or file type')
        expected[name] = entry
    if not expected or sum(x['size'] for x in expected.values()) > 1024**3:
        raise ValueError('Invalid source size')
    return expected


def blob_hash(p):
    data = p.read_bytes()
    return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()


def incremental_source(tmp, sha, base, expected):
    # Materialize a new tree, never edit the current revision or copy extra files.
    if base.is_symlink() or any(p.is_symlink() for p in base.rglob('*')):
        raise ValueError('Unexpected base symlink')
    target = tmp / 'source'
    target.mkdir()
    changed = []
    for name, entry in expected.items():
        old = base / name
        dest = target / name
        dest.parent.mkdir(exist_ok=True, parents=True)
        if old.is_file() and old.stat().st_size == entry['size'] and blob_hash(old) == entry['sha']:
            shutil.copyfile(old, dest)
        else:
            changed.append(name)
    print(f'Fetching {len(changed)} changed files of {len(expected)} for {sha}', flush=True)

    def download(name):
        entry = expected[name]
        dest = target / name
        oid = entry['sha']
        if not re.fullmatch(r'[a-f0-9]{40}', oid):
            raise ValueError('Invalid Git blob ID')
        sources = [
            ('raw', f'https://raw.githubusercontent.com/{REPO}/{sha}/{quote(name)}'),
            ('blob', f'{API}/git/blobs/{oid}'),
        ]
        for channel, url in sources:
            try:
                headers = ['-H', 'Accept: application/vnd.github.raw+json'] if channel == 'blob' else []
                run(['curl', '--fail', '--silent', '--show-error', '--connect-timeout', '10',
                     '--speed-limit', '512', '--speed-time', '15', '--max-time', '100',
                     '--max-filesize', str(max(1, entry['size'])), *headers,
                     '--output', str(dest), url], timeout=110)
                if dest.stat().st_size != entry['size'] or blob_hash(dest) != oid:
                    raise ValueError('Git blob verification failed: '+name)
                if channel == 'blob':
                    print(f'GitHub blob fallback verified: {oid}', flush=True)
                return
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                if channel == 'blob':
                    raise
                print(f'Raw fetch failed; trying verified GitHub blob: {oid}', flush=True)

    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(download, changed))
    return target


def verify_source(target, sha, expected=None):
    if expected is None:
        expected = source_tree(sha)
    if target.is_symlink() or any(p.is_symlink() for p in target.rglob('*')):
        raise ValueError('Unexpected source symlink')
    actual_files = {str(p.relative_to(target)):p for p in target.rglob('*') if p.is_file()}
    if set(actual_files) != set(expected): raise ValueError('Source tree paths mismatch')
    for name,p in actual_files.items():
        if blob_hash(p) != expected[name]['sha']:
            raise ValueError('Complete source tree hash mismatch: '+name)
        p.chmod(0o755 if expected[name]['mode']=='100755' else 0o644)

def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    with (ROOT / 'deploy.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('Another deployment is running', flush=True)
            return
        sha = fetch_json(f'{API}/commits/{BRANCH}')['sha']
        if not re.fullmatch(r'[0-9a-f]{40}', sha):
            raise ValueError('Invalid GitHub revision')
        current = health()
        if current.get('success') and current.get('commit') == sha:
            print(f'Already healthy at {sha}', flush=True)
            return
        if not checks_passed(sha):
            print(f'Waiting for successful GitHub checks on {sha}', flush=True)
            return
        if shutil.disk_usage(ROOT).free < 3 * 1024**3:
            raise RuntimeError('Less than 3 GiB free; preserving current website')
        releases = ROOT / 'releases'
        releases.mkdir(exist_ok=True)
        release = releases / sha
        if not release.exists():
            with tempfile.TemporaryDirectory(prefix='.download-', dir=releases) as tmp:
                tmp = Path(tmp)
                base = current.get('commit')
                expected = source_tree(sha)
                if isinstance(base, str) and re.fullmatch(r'[0-9a-f]{40}', base) and (releases / base).is_dir():
                    source = incremental_source(tmp, sha, releases / base, expected)
                else:
                    source = download_source(tmp, sha)
                verify_source(source, sha, expected)
                source.rename(release)
        else:
            verify_source(release, sha)
        env = dict(os.environ, GIT_COMMIT_SHA=sha, GIT_BRANCH=BRANCH)
        compose = ['sudo', 'env', f'GIT_COMMIT_SHA={sha}', f'GIT_BRANCH={BRANCH}', 'docker', 'compose', '--project-name', 'deploy', '--env-file', str(ROOT/'shared/app.env'), '--env-file', str(ROOT/'shared/app.env.local'), '-f', str(release/'deploy/docker-compose.prod.yml')]
        previous = subprocess.run(['sudo', 'docker', 'inspect', '--format', '{{.Image}}', 'deploy-app-1'], capture_output=True, text=True).stdout.strip()
        if not re.fullmatch(r'sha256:[0-9a-f]{64}', previous):
            raise RuntimeError('No rollback image; preserving current website')
        run(['sudo', 'docker', 'tag', previous, 'deploy-app:rollback'])
        print(f'Building GitHub {BRANCH} {sha}', flush=True)
        run(compose + ['build', 'app'], env=env, timeout=1500)
        if fetch_json(f'{API}/commits/{BRANCH}')['sha'] != sha or not checks_passed(sha):
            print('Revision superseded or checks changed, preserving current website', flush=True)
            return
        try:
            run(compose + ['up', '-d', '--no-build', 'app'], env=env, timeout=120)
            for _ in range(36):
                state = health()
                if state.get('success') and state.get('commit') == sha:
                    receipt = {'commit': sha, 'previousCommit': current.get('commit'), 'source': f'https://github.com/{REPO}/tree/{sha}', 'verifiedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
                    tmp = ROOT/'last-deploy.json.tmp'
                    tmp.write_text(json.dumps(receipt, indent=2)+'\n')
                    tmp.replace(ROOT/'last-deploy.json')
                    print(f'Deployment healthy at {sha}', flush=True)
                    # Still under deploy.lock: only unused build cache is eligible.
                    # Preserve running containers, tagged rollback image and volumes.
                    try:
                        run(['sudo', 'docker', 'builder', 'prune', '--force', '--keep-storage', '6GB'], timeout=300)
                    except Exception as exc:
                        print(f'Cache maintenance failed; healthy deployment retained: {type(exc).__name__}', flush=True)
                    return
                time.sleep(5)
            raise RuntimeError('New website failed its revision health check')
        except Exception:
            if re.fullmatch(r'sha256:[0-9a-f]{64}', previous):
                print('Restoring previous application image', flush=True)
                run(['sudo', 'docker', 'tag', previous, 'deploy-app:latest'])
                run(compose + ['up', '-d', '--no-build', 'app'], env=env, timeout=120)
            raise

if __name__ == '__main__':
    main()
