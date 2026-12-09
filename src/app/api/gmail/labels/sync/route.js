import { NextResponse } from 'next/server';
import { listAllProjects } from '@/app/api/projects/route';
import { getDbConfig, query } from '@/lib/db';
import { gmailFetch } from '@/lib/gmail-api';
import { getValidGmailAccessToken } from '@/lib/gmail-auth';
import {
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const { accessToken, updatedFallbackCookie } = await getValidGmailAccessToken(
      session,
      fallbackCookie
    );

    const labelsRes = await gmailFetch(accessToken, '/labels');
    const allLabels = Array.isArray(labelsRes.labels) ? labelsRes.labels : [];
    const userLabels = allLabels
      .filter((l) => l.type === 'user' && l.name)
      .map((l) => ({
        id: l.id,
        name: String(l.name).trim().slice(0, 120),
      }))
      .filter((l) => l.name.length > 0);

    const existingRows = await query(
      'SELECT LOWER(name) AS lname FROM projects WHERE is_archived = 0'
    );
    const existingSet = new Set(existingRows.map((r) => r.lname));

    let addedCount = 0;
    for (const lbl of userLabels) {
      const key = lbl.name.toLowerCase();
      if (existingSet.has(key)) continue;

      await query(
        "INSERT INTO projects (name, status, priority, created_by) VALUES (?, 'In Progress', 'Medium', ?)",
        [lbl.name, session.userId || null]
      );
      existingSet.add(key);
      addedCount += 1;
    }

    const projects = await listAllProjects();
    const response = NextResponse.json({
      ok: true,
      totalGmailLabels: userLabels.length,
      addedCount,
      projects,
    });

    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }

    return response;
  } catch (err) {
    console.error('Sync Gmail labels error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to sync Gmail labels' },
      { status: 400 }
    );
  }
}
