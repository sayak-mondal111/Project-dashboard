import { NextResponse } from 'next/server';
import { getValidGmailAccessToken } from '@/lib/gmail-auth';
import { getGmailMessageDetail, listGmailMessages } from '@/lib/gmail-api';
import { getSessionFromRequest, GMAIL_FALLBACK_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const projectQuery = String(searchParams.get('project') || '').trim();
    const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;
    const { accessToken } = await getValidGmailAccessToken(session, fallbackCookie);

    if (!accessToken) {
      return NextResponse.json({ error: 'Gmail is not connected.' }, { status: 401 });
    }

    const q = projectQuery
      ? `"${projectQuery}" ("Monthly SEO" OR "GMB Report")`
      : '("Monthly SEO" OR "GMB Report")';

    const listRes = await listGmailMessages(accessToken, { maxResults: 20, q });
    const messages = listRes.messages || [];

    const detailed = await Promise.all(
      messages.slice(0, 12).map(async (m) => {
        try {
          const detail = await getGmailMessageDetail(accessToken, m.id);
          return {
            id: detail.id,
            subject: detail.subject,
            from: detail.from,
            date: detail.date,
            bodyHtml: detail.bodyHtml,
            bodyText: detail.bodyText,
            attachments: detail.attachments || [],
          };
        } catch {
          return null;
        }
      })
    );

    return NextResponse.json({
      reports: detailed.filter(Boolean),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch SEO monthly reports.' },
      { status: 500 }
    );
  }
}
