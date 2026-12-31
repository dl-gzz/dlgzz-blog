# GitHub → production

2026-12-31: Repository units now target the reviewed Python runner directly.
Keep the server's effective two-minute schedule. Git pushes do not install host units.
If raw.githubusercontent.com stalls, curl stops the slow transfer and the runner
tries GitHub's Git Blobs API by immutable object ID. Both paths require exact
size and Git blob hash before full-tree verification. On dual failure the live
app stays untouched and the timer retries. Check logs for "GitHub blob fallback verified".

Production polls the public GitHub repository `dl-gzz/dlgzz-blog` branch `production` every two minutes. Release by fast-forwarding this branch from the last production revision after review. Neither main nor development branches deploy. A successful push run of `one-worker-os.yml` is required for that exact production SHA before build and again before switching. We use the complete Git tree to reuse matching files from the live snapshot, fetch changes by commit from raw.githubusercontent.com, and verify every file before building. Without a live snapshot the runner falls back to a pinned codeload archive. No server write token, external mirror or webhook is needed.

To pause releases, stop `dlgzz-deploy.timer` and check for a running service before maintenance. To undo a published change, revert it on production, run checks and push the new commit; avoid force pushes. Resume the timer after maintenance.

Current server: Tencent Cloud Shanghai CVM, existing `dlgzz-deploy.timer` and `dlgzz-deploy.service`, ubuntu user. Runner is `/opt/dlgzz/bin/poll-github-release.py` (reviewed copy of this repository's script). Existing service and timer have `github-source.conf` drop-ins: ExecStart is Python runner; OnUnitActiveSec is two minutes. Runner changes require explicit installation; pushing articles or site code does not.

- Source snapshots: `/opt/dlgzz/releases/<commit>`; old Git checkout `/opt/dlgzz/app` is preserved and is no longer the production version authority.
- Existing configuration remains in `/opt/dlgzz/shared/`; never print or commit those environment files.
- Container project remains `deploy`, app `deploy-app-1`, port bound to localhost only.
- Build finishes before replacing app. Health must report the exact commit. Failure after replacement restores the previous local image. Failed build leaves running app untouched.
- Completion receipt: `/opt/dlgzz/last-deploy.json`. Public check: `https://www.dlgzz.com/api/health/build`.
- Blog plugin additionally verifies exact MDX contentHash, article page, and images through the mini-program API; GitHub push alone is not completion.
- Inspect: `systemctl status dlgzz-deploy.timer dlgzz-deploy.service --no-pager` and `journalctl -u dlgzz-deploy.service -n 60 --no-pager`.
- Disk below 3 GiB free refuses a new build. Source snapshots are retained for diagnosis; review retention periodically rather than deleting application data.
- A server reboot keeps the existing enabled timer. Internet availability and build duration still determine publishing latency.

Validation: `python3 scripts/test-github-release.py` covers no-op, build failure preserving live app, health failure rollback, and successful revision receipt.

## Build cache retention

Dependency installation uses empty MDX collection directories, independent of article content. The builder regenerates MDX from the actual content before building. Next compilation cache is removed in the same build instruction so it is not persisted in the completed layer.

Before each build the running image is tagged `deploy-app:rollback`. After exact-revision health verification, under the deployment lock, unused builder cache is pruned with `--keep-storage 6GB`. This is a retention target, not a hard disk quota; in-use layers may remain. Cleanup failure logs a warning without rolling back a healthy release. Containers, volumes and tagged images are not pruned. The installed runner must be updated explicitly to activate this policy.
