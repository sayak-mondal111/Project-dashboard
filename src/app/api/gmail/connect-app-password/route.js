import { NextResponse } from 'next/server';
import { persistGmailAppPassword } from '@/lib/gmail-auth';
import { verifyImapCredentials } from '@/lib/gmail-imap';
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

  try {
    const body = await request.json();
    const rawEmail = String(body?.gmailAddress || '').trim().toLowerCase();
    const rawPassword = String(body?.appPassword || '');

    // Live-verify against imap.gmail.com:993 before saving
    const verified = await verifyImapCredentials({
      gmailAddress: rawEmail,
      appPassword: rawPassword,
    });

    const { fallbackTokenCookie } = await persistGmailAppPassword({
      session,
      gmailAddress: verified.gmailAddress,
      appPassword: verified.appPassword,
    });

    const updatedSessionToken = await createSessionToken({
      ...session,
      gmailConnected: true,
      gmailAddress: verified.gmailAddress,
    });

    const response = NextResponse.json({
      ok: true,
      connection: {
        connected: true,
        connectionType: 'imap_smtp',
        gmailAddress: verified.gmailAddress,
        status: 'connected',
        scopes: ['imap_smtp'],
        tokenExpiresAt: null,
        lastSyncedAt: null,
        lastError: null,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, updatedSessionToken, getCookieOptions());
    if (fallbackTokenCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, fallbackTokenCookie, getCookieOptions());
    } else {
      response.cookies.delete(GMAIL_FALLBACK_COOKIE_NAME);
    }

    return response;
  } catch (err) {
    console.error('Gmail App Password connect error:', err);
    return NextResponse.json(
      { error: err?.message || 'Could not connect Gmail with App Password.' },
      { status: 400 }
    );
  }
}
