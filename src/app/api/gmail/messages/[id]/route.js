import { NextResponse } from 'next/server';
import {
  decodeHtmlEntities,
  extractHeader,
  gmailFetch,
  parseGmailPayload,
} from '@/lib/gmail-api';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { getImapMessageDetail, isImapMessageId } from '@/lib/gmail-imap';
import { getNylasMessageDetail, isNylasMessageId } from '@/lib/nylas';
import {
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: 'Message ID is required' }, { status: 400 });
  }

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const creds = await getGmailConnectionCredentials(session, fallbackCookie);
    const { updatedFallbackCookie } = creds;

    if (creds.mode === 'nylas' || isNylasMessageId(id)) {
      if (creds.mode !== 'nylas') {
        return NextResponse.json({ error: 'Reconnect Gmail via Nylas to read this message.' }, { status: 400 });
      }
      const detail = await getNylasMessageDetail({ grantId: creds.grantId, messageId: id });
      return NextResponse.json(detail);
    }

    if (creds.mode === 'imap' || isImapMessageId(id)) {
      if (creds.mode !== 'imap') {
        return NextResponse.json({ error: 'Reconnect Gmail with App Password to read this message.' }, { status: 400 });
      }
      const detail = await getImapMessageDetail({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        messageId: id,
      });
      return NextResponse.json(detail);
    }

    const { accessToken } = creds;

    const msg = await gmailFetch(
      accessToken,
      `/messages/${encodeURIComponent(id)}?format=full`
    );

    const headers = msg.payload?.headers || [];
    const parsed = parseGmailPayload(msg.payload, msg.id);

    const response = NextResponse.json({
      id: msg.id,
      threadId: msg.threadId,
      subject: extractHeader(headers, 'Subject') || '(No Subject)',
      from: extractHeader(headers, 'From'),
      to: extractHeader(headers, 'To'),
      cc: extractHeader(headers, 'Cc'),
      replyTo: extractHeader(headers, 'Reply-To'),
      messageIdHeader: extractHeader(headers, 'Message-ID'),
      referencesHeader: extractHeader(headers, 'References'),
      date: extractHeader(headers, 'Date'),
      internalDate: msg.internalDate ? Number(msg.internalDate) : null,
      snippet: decodeHtmlEntities(msg.snippet || ''),
      unread: Array.isArray(msg.labelIds) && msg.labelIds.includes('UNREAD'),
      labelIds: msg.labelIds || [],
      bodyHtml: parsed.bodyHtml,
      bodyText: parsed.bodyText,
      attachments: parsed.attachments,
    });

    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }

    return response;
  } catch (err) {
    console.error('Gmail message detail error:', err);
    return NextResponse.json(
      { error: err.message || 'Could not load full email' },
      { status: 400 }
    );
  }
}
