# GitHub → production

Production checks public GitHub `dl-gzz/dlgzz-blog` main every two minutes, then builds the exact commit using GitHub API over HTTPS, downloading changed files and checking the complete Git tree. The previous verified snapshot is reused as the next base. This avoids the server's unreachable github.com Git endpoint. No third-party mirror, GitHub write token, webhook public port, or chat automation is needed.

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

Before enabling strict database TLS, verify the database hostname and CA chain from the CVM. Set `DATABASE_SSL=verify-full` in the existing production config; if the provider uses a private CA, mount its certificate read-only in the app container and set `DATABASE_SSL_CA_PATH`. Both the application connection and blog search use the same policy. An unset mode preserves compatibility; it does not verify the certificate. Never put private downloads in `public/files`; deploy them under `private-files` or mount that directory privately.

## Build cache retention

Dependency installation uses empty MDX collection directories, independent of article content. The builder regenerates MDX from the actual content before building. Next compilation cache is removed in the same build instruction so it is not persisted in the completed layer.

Before each build the running image is tagged `deploy-app:rollback`. After exact-revision health verification, under the deployment lock, unused builder cache is pruned with `--keep-storage 6GB`. This is a retention target, not a hard disk quota; in-use layers may remain. Cleanup failure logs a warning without rolling back a healthy release. Containers, volumes and tagged images are not pruned. The installed runner must be updated explicitly to activate this policy.
