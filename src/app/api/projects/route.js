import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = [
  'Not Started',
  'In Progress',
  'On Hold',
  'Pending Client Approval',
  'Completed',
  'Cancelled',
];

const VALID_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const VALID_CATEGORIES = ['seo', 'development'];

async function upsertClient({
  clientName,
  clientEmail,
  clientEmails,
  clientPhone,
  existingClientId = null,
  userId = null,
}) {
  const cleanName = String(clientName || '').trim().slice(0, 150);
  const emailList = Array.isArray(clientEmails)
    ? Array.from(
        new Set(
          clientEmails
            .map((e) => String(e || '').trim().toLowerCase().slice(0, 190))
            .filter((e) => e.includes('@'))
        )
      )
    : [];
  const singleEmail = String(clientEmail || '').trim().toLowerCase().slice(0, 190);
  if (singleEmail && singleEmail.includes('@') && !emailList.includes(singleEmail)) {
    emailList.unshift(singleEmail);
  }

  const cleanEmail = emailList[0] || '';
  const secondaryEmails = emailList.length > 1 ? emailList.slice(1).join(', ') : null;
  const cleanPhone = String(clientPhone || '').trim().slice(0, 40) || null;

  if (!cleanName && !cleanEmail && !cleanPhone) {
    return existingClientId;
  }

  let targetId = existingClientId || null;

  if (!targetId && cleanEmail) {
    const byEmail = await query(
      'SELECT id FROM clients WHERE LOWER(email) = LOWER(?) LIMIT 1',
      [cleanEmail]
    );
    targetId = byEmail[0]?.id || null;
  }

  if (!targetId && cleanName) {
    const byName = await query(
      'SELECT id FROM clients WHERE LOWER(client_name) = LOWER(?) LIMIT 1',
      [cleanName]
    );
    targetId = byName[0]?.id || null;
  }

  if (targetId) {
    const current = await query(
      'SELECT client_name, email, secondary_emails, phone FROM clients WHERE id = ? LIMIT 1',
      [targetId]
    );
    const nextName = cleanName || current[0]?.client_name || 'Client';
    const nextEmail = cleanEmail || current[0]?.email || '';
    const nextSecondary =
      Array.isArray(clientEmails) ? secondaryEmails : current[0]?.secondary_emails || null;
    const nextPhone = cleanPhone !== null ? cleanPhone : current[0]?.phone || null;

    await query(
      `UPDATE clients
       SET client_name = ?, email = ?, secondary_emails = ?, phone = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextName, nextEmail, nextSecondary, nextPhone, targetId]
    );
    return targetId;
  }

  const fallbackName = cleanName || (cleanEmail ? cleanEmail.split('@')[0] : 'Client');
  const fallbackEmail = cleanEmail || '';

  await query(
    'INSERT INTO clients (client_name, email, secondary_emails, phone, created_by) VALUES (?, ?, ?, ?, ?)',
    [fallbackName, fallbackEmail, secondaryEmails, cleanPhone, userId]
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

export async function listAllProjects(userId = null) {
  if (!getDbConfig().configured) {
    return [];
  }

  try {
    const userFilter = userId ? 'AND p.created_by = ?' : '';
    const params = userId ? [userId] : [];
    const rows = await query(
      `SELECT p.id, p.name, p.category, p.description, p.status, p.priority,
              p.start_date, p.expected_completion_date, p.assigned_members,
              p.client_id, p.updated_at,
              c.client_name, c.email AS client_email, c.secondary_emails AS client_secondary_emails, c.phone AS client_phone,
              (
                SELECT COUNT(*)
                FROM email_work_items ewi
                WHERE LOWER(COALESCE(ewi.project_label, '')) = LOWER(p.name)
              ) AS tagged_email_count
       FROM projects p
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE p.is_archived = 0 ${userFilter}
       ORDER BY p.updated_at DESC, p.name ASC`,
      params
    );
    return rows;
  } catch {
    return [];
  }
}

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const projects = await listAllProjects(session.userId);
  return NextResponse.json({ projects });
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
    const name = String(body?.name || '').trim().slice(0, 180);
    if (!name) {
      return NextResponse.json({ error: 'Project name is required.' }, { status: 400 });
    }

    const status = VALID_STATUSES.includes(body?.status) ? body.status : 'In Progress';
    const priority = VALID_PRIORITIES.includes(body?.priority) ? body.priority : 'Medium';
    const category = VALID_CATEGORIES.includes(body?.category) ? body.category : 'seo';
    const description = body?.description ? String(body.description).trim() : null;
    const startDate = body?.startDate ? String(body.startDate).trim() : null;
    const dueDate = body?.expectedCompletionDate ? String(body.expectedCompletionDate).trim() : null;
    const assignedMembers = body?.assignedMembers
      ? String(body.assignedMembers).trim().slice(0, 255)
      : null;

    const clientId = await upsertClient({
      clientName: body?.clientName,
      clientEmail: body?.clientEmail,
      clientEmails: body?.clientEmails,
      clientPhone: body?.clientPhone,
      userId: session.userId || null,
    });

    await query(
      `INSERT INTO projects
        (client_id, name, category, description, start_date, expected_completion_date, status, priority, assigned_members, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        clientId,
        name,
        category,
        description,
        startDate || null,
        dueDate || null,
        status,
        priority,
        assignedMembers,
        session.userId || null,
      ]
    );

    const created = await query(
      `SELECT p.id, p.name, p.category, p.description, p.status, p.priority,
              p.start_date, p.expected_completion_date, p.assigned_members,
              p.client_id, p.updated_at,
              c.client_name, c.email AS client_email, c.secondary_emails AS client_secondary_emails, c.phone AS client_phone
       FROM projects p
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE LOWER(p.name) = LOWER(?)
       ORDER BY p.id DESC
       LIMIT 1`,
      [name]
    );

    return NextResponse.json({ ok: true, project: created[0] || null });
  } catch (err) {
    console.error('Create project error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to create project' },
      { status: 400 }
    );
  }
}

export async function PATCH(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const id = Number(body?.id);
    if (!id) {
      return NextResponse.json({ error: 'Project ID is required.' }, { status: 400 });
    }

    const existingRows = await query(
      session.userId
        ? 'SELECT id, client_id, name, category, description, status, priority, start_date, expected_completion_date, assigned_members FROM projects WHERE id = ? AND created_by = ? LIMIT 1'
        : 'SELECT id, client_id, name, category, description, status, priority, start_date, expected_completion_date, assigned_members FROM projects WHERE id = ? LIMIT 1',
      session.userId ? [id, session.userId] : [id]
    );
    const existing = existingRows[0];
    if (!existing) {
      return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
    }

    const hasClientUpdate =
      body?.clientName !== undefined ||
      body?.clientEmail !== undefined ||
      body?.clientEmails !== undefined ||
      body?.clientPhone !== undefined;

    const nextClientId = hasClientUpdate
      ? await upsertClient({
          clientName: body?.clientName,
          clientEmail: body?.clientEmail,
          clientEmails: body?.clientEmails,
          clientPhone: body?.clientPhone,
          existingClientId: existing.client_id,
          userId: session.userId || null,
        })
      : existing.client_id;

    const nextName =
      body?.name !== undefined ? String(body.name).trim().slice(0, 180) : existing.name;
    const nextCategory =
      body?.category && VALID_CATEGORIES.includes(body.category)
        ? body.category
        : existing.category || 'seo';
    const nextStatus =
      body?.status && VALID_STATUSES.includes(body.status) ? body.status : existing.status;
    const nextPriority =
      body?.priority && VALID_PRIORITIES.includes(body.priority) ? body.priority : existing.priority;
    const nextDesc =
      body?.description !== undefined
        ? String(body.description || '').trim() || null
        : existing.description;
    const nextStart =
      body?.startDate !== undefined ? body.startDate || null : existing.start_date;
    const nextDue =
      body?.expectedCompletionDate !== undefined
        ? body.expectedCompletionDate || null
        : existing.expected_completion_date;
    const nextMembers =
      body?.assignedMembers !== undefined
        ? String(body.assignedMembers || '').trim().slice(0, 255) || null
        : existing.assigned_members;

    await query(
      `UPDATE projects
       SET client_id = ?, name = ?, category = ?, description = ?, start_date = ?, expected_completion_date = ?,
           status = ?, priority = ?, assigned_members = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? ${session.userId ? 'AND created_by = ?' : ''}`,
      session.userId
        ? [nextClientId, nextName, nextCategory, nextDesc, nextStart, nextDue, nextStatus, nextPriority, nextMembers, id, session.userId]
        : [nextClientId, nextName, nextCategory, nextDesc, nextStart, nextDue, nextStatus, nextPriority, nextMembers, id]
    );

    const updated = await query(
      `SELECT p.id, p.name, p.category, p.description, p.status, p.priority,
              p.start_date, p.expected_completion_date, p.assigned_members,
              p.client_id, p.updated_at,
              c.client_name, c.email AS client_email, c.secondary_emails AS client_secondary_emails, c.phone AS client_phone
       FROM projects p
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE p.id = ?
       LIMIT 1`,
      [id]
    );

    return NextResponse.json({ ok: true, project: updated[0] || null });
  } catch (err) {
    console.error('Update project error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to update project' },
      { status: 400 }
    );
  }
}

export async function DELETE(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const id = Number(searchParams.get('id'));
  if (!id) {
    return NextResponse.json({ error: 'Project ID is required.' }, { status: 400 });
  }

  await query(
    session.userId
      ? 'UPDATE projects SET is_archived = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND created_by = ?'
      : 'UPDATE projects SET is_archived = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    session.userId ? [id, session.userId] : [id]
  );
  return NextResponse.json({ ok: true, id });
}
