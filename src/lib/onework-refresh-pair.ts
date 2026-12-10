import 'server-only';

import { createHmac } from 'node:crypto';

// A consumed token can only replay its already-issued successor. The DB still
// stores hashes, not bearer secrets. A random per-rotation ID separates pairs.
export function deriveOneWorkRefreshSuccessor(previousSecret: string, id: string) {
  const derive = (kind: string, bytes: number) =>
    createHmac('sha512', previousSecret)
      .update(`onework-oauth-rotation-v2:${kind}:${id}`)
      .digest()
      .subarray(0, bytes)
      .toString('base64url');
  return {
    accessTokenId: `oauth_access_v2_${id}`,
    refreshTokenId: `oauth_refresh_v2_${id}`,
    accessToken: `owat_${derive('access', 32)}`,
    refreshToken: `owrt_${derive('refresh', 40)}`,
  };
}
