import { NextResponse } from 'next/server';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { extractHeader, gmailFetch, parseGmailPayload } from '@/lib/gmail-api';
import { searchImapSeoReports } from '@/lib/gmail-imap';
import { searchNylasSeoReports } from '@/lib/nylas';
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
    const creds = await getGmailConnectionCredentials(session, fallbackCookie);

    if (creds.mode === 'nylas') {
      const reports = await searchNylasSeoReports({
        grantId: creds.grantId,
        projectQuery,
      });
      return NextResponse.json({ reports });
    }

    if (creds.mode === 'imap') {
      const reports = await searchImapSeoReports({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        projectQuery,
      });
      return NextResponse.json({ reports });
    }

    const q = projectQuery
      ? `"${projectQuery}" ("Monthly SEO" OR "GMB Report")`
      : '("Monthly SEO" OR "GMB Report")';

    const listJson = await gmailFetch(
      creds.accessToken,
      `/messages?maxResults=20&q=${encodeURIComponent(q)}`
    );
    const messages = Array.isArray(listJson.messages) ? listJson.messages : [];

    const detailed = await Promise.all(
      messages.slice(0, 12).map(async (m) => {
        try {
          const msg = await gmailFetch(
            creds.accessToken,
            `/messages/${encodeURIComponent(m.id)}?format=full`
          );
          const headers = msg.payload?.headers || [];
          const parsed = parseGmailPayload(msg.payload, msg.id);
          return {
            id: msg.id,
            subject: extractHeader(headers, 'Subject') || '(No Subject)',
            from: extractHeader(headers, 'From'),
            date: extractHeader(headers, 'Date'),
            bodyHtml: parsed.bodyHtml,
            bodyText: parsed.bodyText,
            attachments: parsed.attachments || [],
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
