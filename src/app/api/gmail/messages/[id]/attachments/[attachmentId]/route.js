import { NextResponse } from 'next/server';
import { decodeBase64UrlToBuffer, gmailFetch } from '@/lib/gmail-api';
import { getValidGmailAccessToken } from '@/lib/gmail-auth';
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
    const { accessToken } = await getValidGmailAccessToken(session, fallbackCookie);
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
