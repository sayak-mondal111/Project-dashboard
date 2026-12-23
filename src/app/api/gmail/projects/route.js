import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

async function upsertClient({ clientName, clientEmail, clientPhone, userId }) {
  const cleanName = String(clientName || '').trim().slice(0, 150);
  const cleanEmail = String(clientEmail || '').trim().toLowerCase().slice(0, 190);
  const cleanPhone = String(clientPhone || '').trim().slice(0, 40) || null;

  if (!cleanName && !cleanEmail && !cleanPhone) {
    return null;
  }

  let existing = [];
  if (cleanEmail) {
    existing = await query(
      userId
        ? 'SELECT id, client_name, email, phone FROM clients WHERE LOWER(email) = LOWER(?) AND created_by = ? LIMIT 1'
        : 'SELECT id, client_name, email, phone FROM clients WHERE LOWER(email) = LOWER(?) LIMIT 1',
      userId ? [cleanEmail, userId] : [cleanEmail]
    );
  } else if (cleanName) {
    existing = await query(
      userId
        ? 'SELECT id, client_name, email, phone FROM clients WHERE LOWER(client_name) = LOWER(?) AND created_by = ? LIMIT 1'
        : 'SELECT id, client_name, email, phone FROM clients WHERE LOWER(client_name) = LOWER(?) LIMIT 1',
      userId ? [cleanName, userId] : [cleanName]
    );
  }

  if (existing[0]) {
    const nextName = cleanName || existing[0].client_name;
    const nextEmail = cleanEmail || existing[0].email;
    const nextPhone = cleanPhone !== null ? cleanPhone : existing[0].phone;

    await query(
      `UPDATE clients
       SET client_name = ?, email = ?, phone = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextName, nextEmail, nextPhone, existing[0].id]
    );
    return existing[0].id;
  }

  const fallbackName = cleanName || (cleanEmail ? cleanEmail.split('@')[0] : 'Client');
  const fallbackEmail = cleanEmail || '';

  await query(
    'INSERT INTO clients (client_name, email, phone, created_by) VALUES (?, ?, ?, ?)',
    [fallbackName, fallbackEmail, cleanPhone, userId || null]
  );

  const inserted = cleanEmail
    ? await query('SELECT id FROM clients WHERE LOWER(email) = LOWER(?) ORDER BY id DESC LIMIT 1', [
        cleanEmail,
      ])
    : await query(
        'SELECT id FROM clients WHERE LOWER(client_name) = LOWER(?) ORDER BY id DESC LIMIT 1',
        [fallbackName]
      );

  return inserted[0]?.id || null;
}

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!getDbConfig().configured) {
    return NextResponse.json({ projects: [] });
  }

  try {
    const rows = await query(
      session.userId
        ? `SELECT p.id, p.name, p.status, p.client_id,
                  c.client_name, c.email AS client_email, c.phone AS client_phone
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE p.is_archived = 0 AND p.created_by = ?
           ORDER BY p.name ASC`
        : `SELECT p.id, p.name, p.status, p.client_id,
                  c.client_name, c.email AS client_email, c.phone AS client_phone
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE p.is_archived = 0
           ORDER BY p.name ASC`,
      session.userId ? [session.userId] : []
    );
    return NextResponse.json({ projects: rows });
  } catch (err) {
    console.error('List projects error:', err);
    return NextResponse.json({ projects: [] });
  }
}

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const name = String(body?.name || '').trim().slice(0, 120);
    if (!name) {
      return NextResponse.json({ error: 'Project name is required.' }, { status: 400 });
    }

    const clientId = await upsertClient({
      clientName: body?.clientName,
      clientEmail: body?.clientEmail,
      clientPhone: body?.clientPhone,
      userId: session.userId || null,
    });

    const existing = await query(
      'SELECT id, client_id FROM projects WHERE LOWER(name) = LOWER(?) AND is_archived = 0 LIMIT 1',
      [name]
    );

    let projectId = existing[0]?.id || null;
    if (projectId) {
      if (clientId) {
        await query(
          'UPDATE projects SET client_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [clientId, projectId]
        );
      }
    } else {
      await query(
        "INSERT INTO projects (client_id, name, status, priority, created_by) VALUES (?, ?, 'In Progress', 'Medium', ?)",
        [clientId, name, session.userId || null]
      );
      const created = await query(
        'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) ORDER BY id DESC LIMIT 1',
        [name]
      );
      projectId = created[0]?.id || null;
    }

    const rows = await query(
      `SELECT p.id, p.name, p.status, p.client_id,
              c.client_name, c.email AS client_email, c.phone AS client_phone
       FROM projects p
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE p.id = ?
       LIMIT 1`,
      [projectId]
    );

    return NextResponse.json({ ok: true, project: rows[0] || null });
  } catch (err) {
    console.error('Create project error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to create project label' },
      { status: 400 }
    );
  }
}
