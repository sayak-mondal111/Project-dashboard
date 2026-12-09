import { NextResponse } from 'next/server';
import { getGmailConnectionSummary } from '@/lib/gmail-auth';
import { getSessionFromRequest, GMAIL_FALLBACK_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null, gmail: null }, { status: 401 });
  }

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;
  const gmail = await getGmailConnectionSummary(session, fallbackCookie);

  return NextResponse.json({
    authenticated: true,
    user: {
      userId: session.userId,
      email: session.email,
      name: session.name,
      role: session.role,
      picture: session.picture,
    },
    gmail,
  });
}
