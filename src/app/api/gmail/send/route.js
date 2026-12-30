import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { sendSmtpEmail } from '@/lib/gmail-imap';
import { sendNylasEmail } from '@/lib/nylas';
import {
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
} from '@/lib/session';
import { autoCompleteTasksForMessage } from '@/lib/task-automation';
import { upsertWorkItem } from '@/lib/work-items';

export const dynamic = 'force-dynamic';

function encodeMimeHeader(value = '') {
  const clean = String(value || '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function buildRawMimeMessage({ to, subject, bodyText, inReplyTo = '', references = '', attachments = [] }) {
  const lines = [
    `To: ${String(to || '').replace(/[\r\n]+/g, ' ').trim()}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
  ];

  if (inReplyTo) {
    const cleanReplyTo = String(inReplyTo).replace(/[\r\n]+/g, ' ').trim();
    lines.push(`In-Reply-To: ${cleanReplyTo}`);
    lines.push(`References: ${references ? String(references).replace(/[\r\n]+/g, ' ').trim() : cleanReplyTo}`);
  }

  const encodedBody = Buffer.from(String(bodyText || ''), 'utf8')
    .toString('base64')
    .replace(/(.{76})/g, '$1\r\n');

  let rawEmail = '';
  if (Array.isArray(attachments) && attachments.length > 0) {
    const boundary = `----ProjectHub_${Date.now().toString(36)}`;
    lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    const parts = [
      `--${boundary}\r\nContent-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodedBody}`,
    ];
    for (const att of attachments) {
      const safeName = String(att.name || 'image.png').replace(/["\r\n]/g, '');
      const mimeType = String(att.type || 'image/png');
      const b64 = String(att.base64 || '').replace(/(.{76})/g, '$1\r\n');
      parts.push(
        `--${boundary}\r\nContent-Type: ${mimeType}; name="${safeName}"\r\nContent-Disposition: attachment; filename="${safeName}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64}`
      );
    }
    rawEmail = `${lines.join('\r\n')}\r\n\r\n${parts.join('\r\n')}\r\n--${boundary}--`;
  } else {
    lines.push('Content-Type: text/plain; charset="UTF-8"');
    lines.push('Content-Transfer-Encoding: base64');
    rawEmail = `${lines.join('\r\n')}\r\n\r\n${encodedBody}`;
  }

  return Buffer.from(rawEmail, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const to = String(body?.to || '').trim();
    const subject = String(body?.subject || '').trim();
    const bodyText = String(body?.bodyText || '').trim();
    const messageId = typeof body?.messageId === 'string' ? body.messageId.trim() : '';
    const threadId = typeof body?.threadId === 'string' ? body.threadId.trim() : '';
    const attachments = Array.isArray(body?.attachments) ? body.attachments : [];
    const inReplyTo = typeof body?.inReplyTo === 'string' ? body.inReplyTo.trim() : '';
    const references = typeof body?.references === 'string' ? body.references.trim() : '';
    const senderName = typeof body?.senderName === 'string' ? body.senderName : null;
    const senderEmail = typeof body?.senderEmail === 'string' ? body.senderEmail : null;
    const originalSubject = typeof body?.originalSubject === 'string' ? body.originalSubject : null;

    if (!to || !bodyText) {
      return NextResponse.json(
        { error: 'Recipient (to) and message body are required.' },
        { status: 400 }
      );
    }

    const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;
    const creds = await getGmailConnectionCredentials(session, fallbackCookie);
    const { updatedFallbackCookie } = creds;

    let sendJson = null;
    if (creds.mode === 'nylas') {
      sendJson = await sendNylasEmail({
        grantId: creds.grantId,
        to,
        subject: subject || '(No Subject)',
        bodyText,
        replyToMessageId: messageId,
        attachments,
      });
    } else if (creds.mode === 'imap') {
      sendJson = await sendSmtpEmail({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        senderName: session.name || '',
        to,
        subject: subject || '(No Subject)',
        bodyText,
        inReplyTo,
        references,
        attachments,
      });
    } else {
      const { accessToken } = creds;
      const raw = buildRawMimeMessage({
        to,
        subject: subject || '(No Subject)',
        bodyText,
        inReplyTo,
        references,
        attachments,
      });

      const gmailPayload = { raw };
      if (threadId) {
        gmailPayload.threadId = threadId;
      }

      const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(gmailPayload),
        cache: 'no-store',
      });

      sendJson = await sendRes.json();
      if (!sendRes.ok) {
        throw new Error(sendJson.error?.message || 'Failed to send email via Gmail');
      }
    }

    let completedWorkItem = null;
    let completedTasksCount = 0;
    if (getDbConfig().configured && messageId) {
      try {
        completedWorkItem = await upsertWorkItem({
          userEmail: session.gmailAddress || session.email,
          gmailMessageId: messageId,
          gmailThreadId: threadId || null,
          senderName,
          senderEmail: senderEmail || to,
          subject: originalSubject || subject,
          workStatus: 'completed',
        });
      } catch {
        // Non-fatal work item update
      }
      completedTasksCount = await autoCompleteTasksForMessage({
        userId: session.userId || null,
        gmailMessageId: messageId,
      });
    }

    if (getDbConfig().configured && session.userId) {
      try {
        await query(
          'INSERT INTO activity_logs (user_id, action, entity_type, details) VALUES (?, ?, ?, ?)',
          [session.userId, 'gmail_ai_reply_sent', 'email', `Sent reply to ${to} (${subject})`]
        );
      } catch {
        // Non-fatal audit log failure
      }
    }

    const response = NextResponse.json({
      ok: true,
      id: sendJson.id,
      threadId: sendJson.threadId || threadId,
      workItem: completedWorkItem,
      completedTasksCount,
    });

    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }

    return response;
  } catch (err) {
    console.error('Gmail send error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to send email' },
      { status: 400 }
    );
  }
}
