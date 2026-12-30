import { NextResponse } from 'next/server';
import { decodeBase64UrlToBuffer, gmailFetch } from '@/lib/gmail-api';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { getImapAttachment, isImapMessageId } from '@/lib/gmail-imap';
import { downloadNylasAttachment, isNylasMessageId } from '@/lib/nylas';
import { getSessionFromRequest, GMAIL_FALLBACK_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id, attachmentId } = await params;
  const { searchParams } = new URL(request.url);
  const filename = (searchParams.get('filename') || 'attachment').replace(/["\r\n]/g, '_');
  const mimeType = searchParams.get('mimeType') || 'application/octet-stream';
  const isInline = searchParams.get('inline') === '1';

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const creds = await getGmailConnectionCredentials(session, fallbackCookie);

    if (creds.mode === 'nylas' || isNylasMessageId(id)) {
      if (creds.mode !== 'nylas') {
        return NextResponse.json({ error: 'Reconnect Gmail via Nylas to download this attachment.' }, { status: 400 });
      }
      const buffer = await downloadNylasAttachment({
        grantId: creds.grantId,
        messageId: id,
        attachmentId,
      });
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Disposition': `${isInline ? 'inline' : 'attachment'}; filename="${filename}"`,
          'Content-Length': String(buffer.length),
          'Cache-Control': 'private, max-age=3600',
        },
      });
    }

    if (creds.mode === 'imap' || isImapMessageId(id)) {
      if (creds.mode !== 'imap') {
        return NextResponse.json({ error: 'Reconnect Gmail with App Password to download this attachment.' }, { status: 400 });
      }
      const att = await getImapAttachment({
        gmailAddress: creds.gmailAddress,
        appPassword: creds.appPassword,
        messageId: id,
        attachmentId,
      });
      const safeName = (att.filename || filename).replace(/["\r\n]/g, '_');
      return new NextResponse(att.buffer, {
        status: 200,
        headers: {
          'Content-Type': att.mimeType || mimeType,
          'Content-Disposition': `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`,
          'Content-Length': String(att.buffer.length),
          'Cache-Control': 'private, max-age=3600',
        },
      });
    }

    const { accessToken } = creds;
    const data = await gmailFetch(
      accessToken,
      `/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`
    );

    const buffer = decodeBase64UrlToBuffer(data.data || '');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `${isInline ? 'inline' : 'attachment'}; filename="${filename}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (err) {
    console.error('Attachment download error:', err);
    return NextResponse.json(
      { error: err.message || 'Could not download attachment' },
      { status: 400 }
    );
  }
}
