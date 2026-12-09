import { NextResponse } from 'next/server';
import { disconnectGmailAccount } from '@/lib/gmail-auth';
import {
  createSessionToken,
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    await disconnectGmailAccount(session, fallbackCookie);

    const updatedSessionToken = await createSessionToken({
      ...session,
      gmailConnected: false,
      gmailAddress: null,
    });

    const response = NextResponse.json({ ok: true, gmailConnected: false });
    response.cookies.set(SESSION_COOKIE_NAME, updatedSessionToken, getCookieOptions());
    response.cookies.delete(GMAIL_FALLBACK_COOKIE_NAME);
    return response;
  } catch (err) {
    console.error('Failed to disconnect Gmail:', err);
    return NextResponse.json({ error: err.message || 'Disconnect failed' }, { status: 500 });
  }
}
