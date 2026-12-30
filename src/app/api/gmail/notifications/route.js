import { NextResponse } from 'next/server';
import {
  decodeHtmlEntities,
  extractHeader,
  gmailFetch,
  mapWithConcurrency,
} from '@/lib/gmail-api';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { listImapMessages } from '@/lib/gmail-imap';
import { listNylasMessages } from '@/lib/nylas';
import {
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const creds = await getGmailConnectionCredentials(session, fallbackCookie);
    const { gmailAddress, updatedFallbackCookie } = creds;

    if (creds.mode === 'nylas') {
      const nRes = await listNylasMessages({
        grantId: creds.grantId,
        folder: 'unread',
        maxResults: 8,
      });
      return NextResponse.json({
        connected: true,
        gmailAddress,
        unreadCount: nRes.resultSizeEstimate || nRes.messages.length,
        items: nRes.messages.map((m) => ({
          id: m.id,
          from: m.from,
          subject: m.subject,
          date: m.date,
          internalDate: m.internalDate,
          snippet: m.snippet || '',
        })),
      });
    }

    if (creds.mode === 'imap') {
      const imapRes = await listImapMessages({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        folder: 'unread',
        maxResults: 8,
      });
      return NextResponse.json({
        connected: true,
        gmailAddress,
        unreadCount: imapRes.resultSizeEstimate || imapRes.messages.length,
        items: imapRes.messages.map((m) => ({
          id: m.id,
          from: m.from,
          subject: m.subject,
          date: m.date,
          internalDate: m.internalDate,
          snippet: m.snippet || '',
        })),
      });
    }

    const { accessToken } = creds;

    const qs = new URLSearchParams({
      maxResults: '8',
      labelIds: 'INBOX',
      q: 'is:unread -category:promotions -category:social -category:updates',
    }).toString();

    const listJson = await gmailFetch(accessToken, `/messages?${qs}`);
    const messageRefs = Array.isArray(listJson.messages) ? listJson.messages : [];

    const items = (
      await mapWithConcurrency(messageRefs, 6, async (ref) => {
        try {
          const msg = await gmailFetch(
            accessToken,
            `/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`
          );
          const headers = msg.payload?.headers || [];
          return {
            id: msg.id,
            from: extractHeader(headers, 'From'),
            subject: extractHeader(headers, 'Subject') || '(No Subject)',
            date: extractHeader(headers, 'Date'),
            internalDate: msg.internalDate ? Number(msg.internalDate) : null,
            snippet: decodeHtmlEntities(msg.snippet || ''),
          };
        } catch {
          return null;
        }
      })
    ).filter(Boolean);

    const response = NextResponse.json({
      connected: true,
      gmailAddress,
      unreadCount: Number(listJson.resultSizeEstimate || items.length),
      items,
    });

    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }

    return response;
  } catch {
    return NextResponse.json({
      connected: false,
      gmailAddress: null,
      unreadCount: 0,
      items: [],
    });
  }
}
