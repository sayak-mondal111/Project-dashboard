import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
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

const EXCLUDED_CATEGORY_LABELS = new Set([
  'CATEGORY_PROMOTIONS',
  'CATEGORY_SOCIAL',
  'CATEGORY_UPDATES',
]);

function buildListParams({ folder, q, maxResults, pageToken }) {
  const params = new URLSearchParams();
  params.set('maxResults', String(maxResults));
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const queryParts = [];
  if (folder === 'inbox') {
    params.append('labelIds', 'INBOX');
    queryParts.push('-category:promotions -category:social -category:updates');
  } else if (folder === 'sent') {
    params.append('labelIds', 'SENT');
  } else if (folder === 'unread') {
    params.append('labelIds', 'INBOX');
    queryParts.push('is:unread -category:promotions -category:social -category:updates');
  } else if (folder === 'seen') {
    params.append('labelIds', 'INBOX');
    queryParts.push('is:read -category:promotions -category:social -category:updates');
  } else {
    queryParts.push('-category:promotions -category:social -category:updates');
  }

  if (q && q.trim()) {
    queryParts.push(q.trim());
  }

  if (queryParts.length > 0) {
    params.set('q', queryParts.join(' '));
  }

  return params.toString();
}

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder') || 'inbox';
  const q = searchParams.get('q') || '';
  const pageToken = searchParams.get('pageToken') || '';
  const rawMax = Number(searchParams.get('maxResults') || 50);
  const maxResults = Math.min(Math.max(Number.isFinite(rawMax) ? rawMax : 50, 1), 100);

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const creds = await getGmailConnectionCredentials(session, fallbackCookie);
    const { gmailAddress, updatedFallbackCookie } = creds;

    let resultMessages = [];
    let nextPageToken = null;
    let resultSizeEstimate = 0;

    if (creds.mode === 'nylas') {
      const nRes = await listNylasMessages({
        grantId: creds.grantId,
        folder,
        q,
        maxResults: Math.min(maxResults, 50),
        pageToken,
      });
      resultMessages = nRes.messages;
      nextPageToken = nRes.nextPageToken;
      resultSizeEstimate = nRes.resultSizeEstimate;
    } else if (creds.mode === 'imap') {
      const imapRes = await listImapMessages({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        folder,
        q,
        maxResults: Math.min(maxResults, 40),
        pageToken,
      });
      resultMessages = imapRes.messages;
      nextPageToken = imapRes.nextPageToken;
      resultSizeEstimate = imapRes.resultSizeEstimate;
    } else {
      const accessToken = creds.accessToken;
      const qs = buildListParams({ folder, q, maxResults, pageToken });
      const listJson = await gmailFetch(accessToken, `/messages?${qs}`);
      const messageRefs = Array.isArray(listJson.messages) ? listJson.messages : [];

      const messages = await mapWithConcurrency(messageRefs, 12, async (ref) => {
        try {
          const msg = await gmailFetch(
            accessToken,
            `/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`
          );
          const headers = msg.payload?.headers || [];
          const labelIds = Array.isArray(msg.labelIds) ? msg.labelIds : [];
          if (folder !== 'sent' && labelIds.some((lbl) => EXCLUDED_CATEGORY_LABELS.has(lbl))) {
            return null;
          }
          return {
            id: msg.id,
            threadId: msg.threadId,
            from: extractHeader(headers, 'From'),
            to: extractHeader(headers, 'To'),
            subject: extractHeader(headers, 'Subject') || '(No Subject)',
            date: extractHeader(headers, 'Date'),
            internalDate: msg.internalDate ? Number(msg.internalDate) : null,
            snippet: decodeHtmlEntities(msg.snippet || ''),
            unread: labelIds.includes('UNREAD'),
            labelIds,
          };
        } catch {
          return null;
        }
      });

      resultMessages = messages.filter(Boolean);
      nextPageToken = listJson.nextPageToken || null;
      resultSizeEstimate = Number(listJson.resultSizeEstimate || 0);
    }

    if (getDbConfig().configured && session.userId) {
      try {
        await query(
          'UPDATE connected_accounts SET last_synced_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND gmail_address = ?',
          [session.userId, gmailAddress]
        );
      } catch {
        // Non-fatal sync timestamp update
      }
    }

    const response = NextResponse.json({
      gmailAddress,
      messages: resultMessages,
      nextPageToken,
      resultSizeEstimate,
    });

    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }

    return response;
  } catch (err) {
    console.error('Gmail messages fetch error:', err);
    return NextResponse.json(
      { error: err.message || 'Could not load Gmail messages' },
      { status: 400 }
    );
  }
}
