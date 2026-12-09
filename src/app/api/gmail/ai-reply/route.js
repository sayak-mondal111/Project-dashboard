import { NextResponse } from 'next/server';
import { draftEmailReplyWithGemini, getGeminiConfig } from '@/lib/gemini';
import { extractHeader, gmailFetch, parseGmailPayload } from '@/lib/gmail-api';
import { getValidGmailAccessToken } from '@/lib/gmail-auth';
import { getSessionFromRequest, GMAIL_FALLBACK_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!getGeminiConfig().configured) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured in .env.local' },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const tone = typeof body?.tone === 'string' ? body.tone : 'Professional';
    const instructions = typeof body?.instructions === 'string' ? body.instructions : '';

    let emailData = body?.email || null;

    if (!emailData && body?.messageId) {
      const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;
      const { accessToken } = await getValidGmailAccessToken(session, fallbackCookie);
      const msg = await gmailFetch(
        accessToken,
        `/messages/${encodeURIComponent(body.messageId)}?format=full`
      );
      const headers = msg.payload?.headers || [];
      const parsed = parseGmailPayload(msg.payload);
      emailData = {
        from: extractHeader(headers, 'From'),
        to: extractHeader(headers, 'To'),
        subject: extractHeader(headers, 'Subject') || '(No Subject)',
        snippet: msg.snippet || '',
        bodyText: parsed.bodyText,
        bodyHtml: parsed.bodyHtml,
      };
    }

    if (!emailData) {
      return NextResponse.json({ error: 'Email content or messageId is required' }, { status: 400 });
    }

    const draft = await draftEmailReplyWithGemini({
      email: emailData,
      tone,
      instructions,
      senderName: session.name || session.email?.split('@')[0] || 'Team',
    });

    return NextResponse.json(draft);
  } catch (err) {
    console.error('Gemini AI reply error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to draft AI reply' },
      { status: 400 }
    );
  }
}
