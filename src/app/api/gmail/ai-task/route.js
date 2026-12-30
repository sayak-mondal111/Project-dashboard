import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { extractTaskFromEmailWithGemini, getGeminiConfig } from '@/lib/gemini';
import { extractHeader, gmailFetch, parseGmailPayload } from '@/lib/gmail-api';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { getImapMessageDetail, isImapMessageId } from '@/lib/gmail-imap';
import { getNylasMessageDetail, isNylasMessageId } from '@/lib/nylas';
import { getSessionFromRequest, GMAIL_FALLBACK_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (!getGeminiConfig().configured) {
    return NextResponse.json({ error: 'GEMINI_API_KEY is not configured.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    let emailData = body?.email || null;

    if (!emailData && body?.messageId) {
      const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;
      const creds = await getGmailConnectionCredentials(session, fallbackCookie);
      if (creds.mode === 'nylas' || isNylasMessageId(body.messageId)) {
        const detail = await getNylasMessageDetail({
          grantId: creds.grantId,
          messageId: body.messageId,
        });
        emailData = {
          from: detail.from,
          subject: detail.subject,
          snippet: detail.snippet,
          bodyText: detail.bodyText,
          bodyHtml: detail.bodyHtml,
        };
      } else if (creds.mode === 'imap' || isImapMessageId(body.messageId)) {
        const detail = await getImapMessageDetail({
          gmailAddress: creds.gmailAddress,
          appPassword: creds.appPassword,
          messageId: body.messageId,
        });
        emailData = {
          from: detail.from,
          subject: detail.subject,
          snippet: detail.snippet,
          bodyText: detail.bodyText,
          bodyHtml: detail.bodyHtml,
        };
      } else {
        const msg = await gmailFetch(
          creds.accessToken,
          `/messages/${encodeURIComponent(body.messageId)}?format=full`
        );
        const headers = msg.payload?.headers || [];
        const parsed = parseGmailPayload(msg.payload);
        emailData = {
          from: extractHeader(headers, 'From'),
          subject: extractHeader(headers, 'Subject') || '(No Subject)',
          snippet: msg.snippet || '',
          bodyText: parsed.bodyText,
          bodyHtml: parsed.bodyHtml,
        };
      }
    }

    if (!emailData) {
      return NextResponse.json({ error: 'Email content or messageId is required.' }, { status: 400 });
    }

    let projectNames = [];
    if (getDbConfig().configured) {
      try {
        const rows = await query('SELECT name FROM projects WHERE is_archived = 0 ORDER BY name ASC');
        projectNames = rows.map((r) => r.name);
      } catch {
        // Ignore
      }
    }

    const extracted = await extractTaskFromEmailWithGemini({ email: emailData, projectNames });
    return NextResponse.json({ ok: true, task: extracted });
  } catch (err) {
    console.error('AI task extract error:', err);
    return NextResponse.json({ error: err.message || 'Failed to extract task' }, { status: 400 });
  }
}
