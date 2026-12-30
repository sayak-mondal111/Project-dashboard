import { NextResponse } from 'next/server';
import { decryptPayload } from '@/lib/crypto';
import { persistNylasGrant } from '@/lib/gmail-auth';
import { exchangeNylasCode, getNylasConfig } from '@/lib/nylas';
import {
  createSessionToken,
  getCookieOptions,
  getSafeRedirectPath,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

function redirectWithError(origin, code, detail = '') {
  const errUrl = new URL('/emails', origin);
  errUrl.searchParams.set('error', code);
  if (detail) errUrl.searchParams.set('detail', detail.slice(0, 180));
  const res = NextResponse.redirect(errUrl);
  res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  return res;
}

export async function GET(request) {
  const url = new URL(request.url);
  const oauthError = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (oauthError) {
    return redirectWithError(url.origin, oauthError);
  }

  const savedState = await decryptPayload(request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value);
  if (
    !savedState ||
    savedState.provider !== 'nylas' ||
    !state ||
    savedState.state !== state ||
    !savedState.exp ||
    savedState.exp < Math.floor(Date.now() / 1000)
  ) {
    return redirectWithError(url.origin, 'invalid_state');
  }

  if (!code) {
    return redirectWithError(url.origin, 'missing_code');
  }

  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.redirect(new URL('/login', url.origin));
  }

  const cfg = getNylasConfig(url.origin);
  if (!cfg.configured) {
    return redirectWithError(url.origin, 'nylas_not_configured');
  }

  try {
    const grant = await exchangeNylasCode({
      code,
      clientId: cfg.clientId,
      apiKey: cfg.apiKey,
      redirectUri: cfg.redirectUri,
      apiUri: cfg.apiUri,
    });

    const connectedEmail = grant.email || session.email;
    const { fallbackTokenCookie } = await persistNylasGrant({
      session,
      grantId: grant.grantId,
      email: connectedEmail,
    });

    const sessionToken = await createSessionToken({
      ...session,
      gmailConnected: true,
      gmailAddress: connectedEmail,
    });

    const destination = getSafeRedirectPath(savedState.nextPath, '/emails');
    const redirectUrl = new URL(destination, url.origin);
    redirectUrl.searchParams.set('connected', '1');

    const response = NextResponse.redirect(redirectUrl);
    response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, getCookieOptions());
    if (fallbackTokenCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, fallbackTokenCookie, getCookieOptions());
    } else {
      response.cookies.delete(GMAIL_FALLBACK_COOKIE_NAME);
    }
    return response;
  } catch (err) {
    console.error('Nylas OAuth callback error:', err);
    return redirectWithError(url.origin, 'oauth_failed', err.message);
  }
}
