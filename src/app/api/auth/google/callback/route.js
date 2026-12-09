import { NextResponse } from 'next/server';
import { decryptPayload } from '@/lib/crypto';
import {
  exchangeCodeForTokens,
  fetchGoogleUserProfile,
  getGoogleOAuthConfig,
  persistGoogleLogin,
} from '@/lib/gmail-auth';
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

function redirectWithError(origin, targetPath, errorCode, detail = '') {
  const errUrl = new URL(targetPath, origin);
  errUrl.searchParams.set('error', errorCode);
  if (detail) {
    errUrl.searchParams.set('detail', detail.slice(0, 180));
  }
  const response = NextResponse.redirect(errUrl);
  response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  return response;
}

export async function GET(request) {
  const url = new URL(request.url);
  const oauthError = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  const encryptedStateCookie = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const savedState = await decryptPayload(encryptedStateCookie);

  const fallbackErrorPath = savedState?.mode === 'connect' ? '/emails' : '/login';

  if (oauthError) {
    return redirectWithError(url.origin, fallbackErrorPath, oauthError);
  }

  if (
    !savedState ||
    !state ||
    savedState.state !== state ||
    !savedState.exp ||
    savedState.exp < Math.floor(Date.now() / 1000)
  ) {
    return redirectWithError(url.origin, fallbackErrorPath, 'invalid_state');
  }

  if (!code) {
    return redirectWithError(url.origin, fallbackErrorPath, 'missing_code');
  }

  const oauthConfig = getGoogleOAuthConfig(url.origin);
  if (!oauthConfig.configured) {
    return redirectWithError(url.origin, '/login', 'oauth_not_configured');
  }

  try {
    const tokens = await exchangeCodeForTokens({
      code,
      codeVerifier: savedState.codeVerifier,
      clientId: oauthConfig.clientId,
      clientSecret: oauthConfig.clientSecret,
      redirectUri: oauthConfig.redirectUri,
    });

    const profile = await fetchGoogleUserProfile(tokens.access_token);
    const existingSession = await getSessionFromRequest(request);

    const { user, fallbackTokenCookie } = await persistGoogleLogin({
      profile,
      tokens,
      existingUserId: existingSession?.userId || null,
      mode: savedState.mode || 'login',
    });

    const sessionToken = await createSessionToken(user);
    const destination = getSafeRedirectPath(
      savedState.nextPath,
      savedState.mode === 'connect' ? '/emails' : '/'
    );

    const redirectUrl = new URL(destination, url.origin);
    if (savedState.mode === 'connect') {
      redirectUrl.searchParams.set('connected', '1');
    }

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
    console.error('Google OAuth callback error:', err);
    return redirectWithError(url.origin, fallbackErrorPath, 'oauth_failed', err.message);
  }
}
