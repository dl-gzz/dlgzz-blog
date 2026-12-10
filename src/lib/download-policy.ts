import 'server-only';

import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

export type DownloadAccess = 'public' | 'member' | 'premium';

function isInside(base: string, candidate: string) {
  const relative = path.relative(base, candidate);
  return (
    relative !== '' &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== '..' &&
    !path.isAbsolute(relative)
  );
}

/** Resolve actual files and symlinks before assigning server-owned permissions. */
export async function resolveDownloadFile(root: string, key: string) {
  if (
    key.length > 512 ||
    key.includes('\\') ||
    key.includes('\0') ||
    key.startsWith('/') ||
    key.split('/').some((p) => !p || p.startsWith('.'))
  ) {
    return null;
  }
  for (const [directory, privateFile] of [
    ['private-files', true],
    ['public/files', false],
  ] as const) {
    const base = path.resolve(root, directory);
    const candidate = path.resolve(base, key);
    if (!isInside(base, candidate)) return null;
    try {
      const [actualBase, actualFile] = await Promise.all([
        realpath(base),
        realpath(candidate),
      ]);
      if (!isInside(actualBase, actualFile)) return null;
      const info = await stat(actualFile);
      if (!info.isFile()) return null;
      // Unknown private folders are premium by default. Query parameters cannot
      // downgrade premium files to a logged-in or anonymous download.
      const access: DownloadAccess = !privateFile
        ? 'public'
        : key.startsWith('members/') &&
            path.relative(actualBase, actualFile).startsWith(`members${path.sep}`)
          ? 'member'
          : 'premium';
      return {
        filePath: actualFile,
        fileName: path.basename(actualFile),
        size: info.size,
        access,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return null;
}
