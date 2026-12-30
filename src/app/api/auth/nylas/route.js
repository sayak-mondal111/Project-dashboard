import { NextResponse } from 'next/server';
import { encryptPayload, randomBase64Url } from '@/lib/crypto';
import { buildNylasAuthUrl, getNylasConfig } from '@/lib/nylas';
import {
  getCookieOptions,
  getSafeRedirectPath,
  getSessionFromRequest,
  OAUTH_STATE_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const nextPath = getSafeRedirectPath(url.searchParams.get('next'), '/emails');
  const cfg = getNylasConfig(url.origin);

  if (!cfg.configured) {
    const errUrl = new URL('/emails', url.origin);
    errUrl.searchParams.set('error', 'nylas_not_configured');
    return NextResponse.redirect(errUrl);
  }

  const session = await getSessionFromRequest(request);
  if (!session) {
    const loginUrl = new URL('/login', url.origin);
    loginUrl.searchParams.set('next', nextPath);
    return NextResponse.redirect(loginUrl);
  }

  const state = randomBase64Url(24);
  const encryptedState = await encryptPayload({
    state,
    provider: 'nylas',
    nextPath,
    exp: Math.floor(Date.now() / 1000) + 600,
  });

  const authUrl = buildNylasAuthUrl({
    clientId: cfg.clientId,
    redirectUri: cfg.redirectUri,
    apiUri: cfg.apiUri,
    state,
    loginHint: session.email || '',
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, encryptedState, getCookieOptions(600));
  return response;
}
