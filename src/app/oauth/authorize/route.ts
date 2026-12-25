import {
  OneWorkOAuthError,
  buildOneWorkOAuthRedirect,
  getOneWorkOAuthClient,
  getOneWorkOAuthIssuer,
  isOneWorkOAuthClientRedirectUri,
  prepareOneWorkAuthorizationRequest,
} from '@/lib/onework-oauth';
import { getSession } from '@/lib/server';
import { authorizationParams, authorizationSearch } from '@/lib/onework-oauth-query';
import { type NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

function oauthError(error: unknown) {
  const known =
    error instanceof OneWorkOAuthError
      ? error
      : new OneWorkOAuthError('server_error', '授权服务暂时不可用', 500);
  return NextResponse.json(
    { error: known.code, error_description: known.message },
    { status: known.status, headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * OAuth browser entry point. It validates the client and PKCE request before
 * sending an anonymous user to Better Auth. An authenticated user is sent to
 * the localized consent page, which must call /api/onework/oauth/authorize.
 * No cookie alone can approve a client: approval always requires an explicit
 * POST from that page.
 */
export async function GET(request: NextRequest) {
  const params = authorizationParams(request);
  let authorizationRequest: Awaited<
    ReturnType<typeof prepareOneWorkAuthorizationRequest>
  >;
  try {
    authorizationRequest = await prepareOneWorkAuthorizationRequest(params);
  } catch (error) {
    const clientId = params.get('client_id') || '';
    const redirectUri = params.get('redirect_uri') || '';
    const client = await getOneWorkOAuthClient(clientId).catch(() => null);
    if (
      error instanceof OneWorkOAuthError &&
      client &&
      isOneWorkOAuthClientRedirectUri(client, redirectUri)
    ) {
      return NextResponse.redirect(
        buildOneWorkOAuthRedirect(redirectUri, {
          error: error.code,
          error_description: error.message,
          state: params.get('state') || undefined,
        })
      );
    }
    return oauthError(error);
  }

  const session = await getSession();
  const issuer = getOneWorkOAuthIssuer();
  if (!session?.user?.id) {
    const loginUrl = new URL('/auth/login', issuer);
    loginUrl.searchParams.set(
      'callbackUrl',
      '/oauth/authorize' + authorizationSearch(params)
    );
    return NextResponse.redirect(loginUrl);
  }

  if (params.get('prompt') === 'none') {
    return NextResponse.redirect(
      buildOneWorkOAuthRedirect(authorizationRequest.redirectUri, {
        error: 'interaction_required',
        error_description: '需要用户明确确认授权',
        state: authorizationRequest.state,
      })
    );
  }

  const consentUrl = new URL('/onework/oauth/authorize', issuer);
  consentUrl.search = authorizationSearch(params);
  return NextResponse.redirect(consentUrl);
}
