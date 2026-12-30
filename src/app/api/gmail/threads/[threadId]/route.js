import { NextResponse } from 'next/server';
import {
  decodeHtmlEntities,
  extractHeader,
  gmailFetch,
  parseGmailPayload,
} from '@/lib/gmail-api';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { getImapThreadMessages, isImapThreadId } from '@/lib/gmail-imap';
import { getNylasThreadMessages, isNylasThreadId } from '@/lib/nylas';
import {
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { threadId } = await params;
  if (!threadId) return NextResponse.json({ error: 'threadId is required' }, { status: 400 });

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const creds = await getGmailConnectionCredentials(session, fallbackCookie);
    const { updatedFallbackCookie } = creds;

    if (creds.mode === 'nylas' || isNylasThreadId(threadId)) {
      if (creds.mode !== 'nylas') {
        return NextResponse.json({ threadId, messages: [] });
      }
      const messages = await getNylasThreadMessages({ grantId: creds.grantId, threadId });
      return NextResponse.json({ threadId, messages });
    }

    if (creds.mode === 'imap' || isImapThreadId(threadId)) {
      if (creds.mode !== 'imap') {
        return NextResponse.json({ threadId, messages: [] });
      }
      const messages = await getImapThreadMessages({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        threadId,
      });
      return NextResponse.json({ threadId, messages });
    }

    const { accessToken } = creds;

    const thread = await gmailFetch(
      accessToken,
      `/threads/${encodeURIComponent(threadId)}?format=full`
    );

    const rawMessages = Array.isArray(thread.messages) ? thread.messages : [];
    const messages = rawMessages.map((msg) => {
      const headers = msg.payload?.headers || [];
      const parsed = parseGmailPayload(msg.payload, msg.id);
      return {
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
      };
    });

    const response = NextResponse.json({ threadId: thread.id, messages });
    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }
    return response;
  } catch (err) {
    console.error('Thread fetch error:', err);
    return NextResponse.json({ error: err.message || 'Could not load thread' }, { status: 400 });
  }
}
