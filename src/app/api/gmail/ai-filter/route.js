import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { classifyEmailsWithGemini, getGeminiConfig } from '@/lib/gemini';
import { getSessionFromRequest } from '@/lib/session';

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
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const customPrompt = typeof body?.customPrompt === 'string' ? body.customPrompt : '';

    if (messages.length === 0) {
      return NextResponse.json({ classifications: {} });
    }

    const classifications = await classifyEmailsWithGemini({ messages, customPrompt });

    // Best-effort persist categories if matching synced emails exist in DB
    if (getDbConfig().configured) {
      try {
        for (const [gmailId, info] of Object.entries(classifications)) {
          const responseStatus = info.needsReply
            ? info.category === 'Approval Request'
              ? 'pending_approval'
              : 'pending_reply'
            : 'none';
          await query(
            'UPDATE emails SET custom_category = ?, response_status = ?, updated_at = CURRENT_TIMESTAMP WHERE gmail_message_id = ?',
            [info.category, responseStatus, gmailId]
          );
        }
      } catch {
        // Ignore non-fatal DB sync error when emails are not persisted in SQL yet
      }
    }

    return NextResponse.json({ classifications });
  } catch (err) {
    console.error('Gemini AI filter error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to classify emails with Gemini' },
      { status: 400 }
    );
  }
}
