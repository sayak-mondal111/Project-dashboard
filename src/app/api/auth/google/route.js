import { NextResponse } from 'next/server';
import { encryptPayload, randomBase64Url, sha256Base64Url } from '@/lib/crypto';
import { buildGoogleAuthUrl, getGoogleOAuthConfig } from '@/lib/gmail-auth';
import {
  getCookieOptions,
  getSafeRedirectPath,
  getSessionFromRequest,
  OAUTH_STATE_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') === 'connect' ? 'connect' : 'login';
  const defaultNext = mode === 'connect' ? '/emails' : '/';
  const nextPath = getSafeRedirectPath(url.searchParams.get('next'), defaultNext);

  const oauthConfig = getGoogleOAuthConfig(url.origin);
  if (!oauthConfig.configured) {
    const errorUrl = new URL('/login', url.origin);
    errorUrl.searchParams.set('error', 'oauth_not_configured');
    return NextResponse.redirect(errorUrl);
  }

  const session = await getSessionFromRequest(request);
  const state = randomBase64Url(24);
  const codeVerifier = randomBase64Url(32);
  const codeChallenge = await sha256Base64Url(codeVerifier);

  const encryptedState = await encryptPayload({
    state,
    codeVerifier,
    mode,
    nextPath,
    exp: Math.floor(Date.now() / 1000) + 600,
  });

  const authUrl = buildGoogleAuthUrl({
    clientId: oauthConfig.clientId,
    redirectUri: oauthConfig.redirectUri,
    state,
    codeChallenge,
    mode,
    loginHint: mode === 'connect' ? session?.email || '' : '',
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, encryptedState, getCookieOptions(600));
  return response;
}
