import { NextResponse } from 'next/server';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { isImapMessageId, performImapAction } from '@/lib/gmail-imap';
import { isNylasMessageId, performNylasAction } from '@/lib/nylas';
import {
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
} from '@/lib/session';
import { deleteWorkItem } from '@/lib/work-items';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const body = await request.json();
    const action = body?.action;
    const messageId = String(body?.messageId || '').trim();

    if (!messageId || !['mark_unread', 'mark_read', 'trash'].includes(action)) {
      return NextResponse.json({ error: 'Valid action and messageId are required.' }, { status: 400 });
    }

    const creds = await getGmailConnectionCredentials(session, fallbackCookie);
    const { updatedFallbackCookie } = creds;

    if (creds.mode === 'nylas' || isNylasMessageId(messageId)) {
      if (creds.mode !== 'nylas') {
        return NextResponse.json({ error: 'Reconnect Gmail via Nylas to perform this action.' }, { status: 400 });
      }
      await performNylasAction({ grantId: creds.grantId, messageId, action });
      if (action === 'trash') {
        try {
          await deleteWorkItem(session.gmailAddress || session.email, messageId);
        } catch {
          // Non-fatal cleanup
        }
      }
      return NextResponse.json({ ok: true, action, messageId });
    }

    if (creds.mode === 'imap' || isImapMessageId(messageId)) {
      if (creds.mode !== 'imap') {
        return NextResponse.json({ error: 'Reconnect Gmail with App Password to perform this action.' }, { status: 400 });
      }
      await performImapAction({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        messageId,
        action,
      });
      if (action === 'trash') {
        try {
          await deleteWorkItem(session.gmailAddress || session.email, messageId);
        } catch {
          // Non-fatal cleanup
        }
      }
      return NextResponse.json({ ok: true, action, messageId });
    }

    const { accessToken } = creds;

    let gmailRes;
    if (action === 'trash') {
      gmailRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        }
      );
    } else {
      const modifyBody =
        action === 'mark_unread'
          ? { addLabelIds: ['UNREAD'] }
          : { removeLabelIds: ['UNREAD'] };

      gmailRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(modifyBody),
          cache: 'no-store',
        }
      );
    }

    const gmailJson = await gmailRes.json().catch(() => ({}));
    if (!gmailRes.ok) {
      const msg = gmailJson.error?.message || `Gmail API error (${gmailRes.status})`;
      const insufficient =
        gmailRes.status === 403 ||
        /insufficient|permission|scope/i.test(msg);

      return NextResponse.json(
        {
          error: insufficient
            ? 'Gmail modify permission needed. Click "Switch Account" at top-right once to grant permission.'
            : msg,
          needsReconnect: insufficient,
        },
        { status: gmailRes.status === 403 ? 403 : 400 }
      );
    }

    if (action === 'trash') {
      try {
        await deleteWorkItem(session.gmailAddress || session.email, messageId);
      } catch {
        // Non-fatal cleanup
      }
    }

    const response = NextResponse.json({ ok: true, action, messageId });
    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }
    return response;
  } catch (err) {
    console.error('Gmail action error:', err);
    return NextResponse.json({ error: err.message || 'Gmail action failed' }, { status: 400 });
  }
}
