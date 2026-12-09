import { NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/session';
import { deleteWorkItem, listWorkItems, upsertWorkItem } from '@/lib/work-items';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const items = await listWorkItems(session.gmailAddress || session.email);
  return NextResponse.json({ items });
}

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const userEmail = session.gmailAddress || session.email;
    const gmailMessageId = String(body?.gmailMessageId || '').trim();

    if (!gmailMessageId) {
      return NextResponse.json({ error: 'gmailMessageId is required' }, { status: 400 });
    }

    if (body?.workStatus === 'none') {
      await deleteWorkItem(userEmail, gmailMessageId);
      return NextResponse.json({ ok: true, removed: true, gmailMessageId });
    }

    const item = await upsertWorkItem({
      userEmail,
      gmailMessageId,
      gmailThreadId: body?.gmailThreadId || null,
      senderName: body?.senderName || null,
      senderEmail: body?.senderEmail || null,
      subject: body?.subject || null,
      snippet: body?.snippet || null,
      workStatus: body?.workStatus,
      projectLabel: body?.projectLabel,
      note: body?.note !== undefined ? body.note : null,
    });

    return NextResponse.json({ ok: true, item });
  } catch (err) {
    console.error('Work item update error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to save work status' },
      { status: 400 }
    );
  }
}
