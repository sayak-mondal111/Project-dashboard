import { cookies } from 'next/headers';
import { decryptPayload, encryptPayload } from './crypto';

export const SESSION_COOKIE_NAME = 'projecthub_session';
export const OAUTH_STATE_COOKIE_NAME = 'projecthub_oauth_state';
export const GMAIL_FALLBACK_COOKIE_NAME = 'projecthub_gmail_tokens';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function getCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

/**
 * Validates that a post-login redirect target is an internal relative path.
 */
export function getSafeRedirectPath(rawNext, fallback = '/') {
  if (typeof rawNext !== 'string') return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  return trimmed;
}

export async function createSessionToken(sessionUser) {
  const nowSec = Math.floor(Date.now() / 1000);
  return encryptPayload({
    userId: sessionUser.userId ?? null,
    email: sessionUser.email,
    name: sessionUser.name || sessionUser.email,
    role: sessionUser.role || 'admin',
    picture: sessionUser.picture || null,
    gmailConnected: Boolean(sessionUser.gmailConnected),
    gmailAddress: sessionUser.gmailAddress || sessionUser.email,
    iat: nowSec,
    exp: nowSec + SESSION_MAX_AGE_SECONDS,
  });
}

export async function verifySessionToken(token) {
  if (!token) return null;
  const payload = await decryptPayload(token);
  if (!payload || !payload.email || !payload.exp) {
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.exp <= nowSec) {
    return null;
  }
  return payload;
}

export async function getSessionFromRequest(request) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function getServerSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
