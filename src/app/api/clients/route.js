import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function listAllClients(userId = null, userEmail = null) {
  if (!getDbConfig().configured) return [];
  try {
    const clientClause = userId ? 'WHERE c.created_by = ?' : '';
    const projectClause = userId ? 'AND created_by = ?' : '';
    const userIdParams = userId ? [userId] : [];
    const emailList = Array.from(
      new Set((Array.isArray(userEmail) ? userEmail : [userEmail]).filter(Boolean).map((e) => String(e).toLowerCase()))
    );
    const emailPlaceholders = emailList.map(() => '?').join(', ');

    const [clients, projects, workItems] = await Promise.all([
      query(
        `SELECT c.id, c.client_name, c.company_name, c.email, c.secondary_emails, c.phone, c.notes, c.updated_at
         FROM clients c
         ${clientClause}
         ORDER BY c.client_name ASC`,
        userIdParams
      ),
      query(
        `SELECT id, client_id, name, category, status, priority
         FROM projects
         WHERE is_archived = 0 AND client_id IS NOT NULL ${projectClause}
         ORDER BY updated_at DESC`,
        userIdParams
      ),
      emailList.length > 0
        ? query(
            `SELECT gmail_message_id, sender_email, subject, work_status, project_label, updated_at
             FROM email_work_items
             WHERE work_status != 'ignored' AND LOWER(user_email) IN (${emailPlaceholders})
             ORDER BY updated_at DESC`,
            emailList
          ).catch(() => [])
        : Promise.resolve([]),
    ]);

    const projectsByClient = new Map();
    for (const p of projects) {
      if (!projectsByClient.has(p.client_id)) projectsByClient.set(p.client_id, []);
      projectsByClient.get(p.client_id).push(p);
    }

    return clients.map((c) => {
      const cProjects = projectsByClient.get(c.id) || [];
      const emailSet = new Set();
      if (c.email) emailSet.add(String(c.email).trim().toLowerCase());
      if (c.secondary_emails) {
        for (const extra of String(c.secondary_emails).split(/[,;\s]+/)) {
          const clean = extra.trim().toLowerCase();
          if (clean.includes('@')) emailSet.add(clean);
        }
      }

      const cEmails = workItems.filter((w) =>
        emailSet.has(String(w.sender_email || '').trim().toLowerCase())
      );

      return {
        ...c,
        project_count: cProjects.length,
        active_project_count: cProjects.filter(
          (p) => p.status === 'In Progress' || p.status === 'Pending Client Approval'
        ).length,
        seo_project_count: cProjects.filter((p) => (p.category || 'seo') === 'seo').length,
        dev_project_count: cProjects.filter((p) => p.category === 'development').length,
        pending_email_count: cEmails.filter(
          (e) => e.work_status === 'pending' || e.work_status === 'in_progress'
        ).length,
        projects: cProjects,
        recent_emails: cEmails.slice(0, 6),
      };
    });
  } catch {
    return [];
  }
}

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const clients = await listAllClients(session.userId || null, [session.gmailAddress, session.email]);
  return NextResponse.json({ clients });
}

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const clientName = String(body?.clientName || '').trim().slice(0, 150);
    const companyName = body?.companyName ? String(body.companyName).trim().slice(0, 180) : null;
    const email = String(body?.email || '').trim().toLowerCase().slice(0, 190);
    const secondaryEmails = body?.secondaryEmails ? String(body.secondaryEmails).trim() : null;
    const phone = body?.phone ? String(body.phone).trim().slice(0, 40) : null;
    const notes = body?.notes ? String(body.notes).trim() : null;

    if (!clientName) {
      return NextResponse.json({ error: 'Client name is required.' }, { status: 400 });
    }

    await query(
      `INSERT INTO clients (client_name, company_name, email, secondary_emails, phone, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [clientName, companyName, email, secondaryEmails, phone, notes, session.userId || null]
    );

    const rows = await query(
      session.userId
        ? `SELECT id, client_name, company_name, email, secondary_emails, phone, notes, updated_at
           FROM clients WHERE LOWER(client_name) = LOWER(?) AND created_by = ? ORDER BY id DESC LIMIT 1`
        : `SELECT id, client_name, company_name, email, secondary_emails, phone, notes, updated_at
           FROM clients WHERE LOWER(client_name) = LOWER(?) ORDER BY id DESC LIMIT 1`,
      session.userId ? [clientName, session.userId] : [clientName]
    );

    return NextResponse.json({ ok: true, client: { ...rows[0], project_count: 0, active_project_count: 0 } });
  } catch (err) {
    console.error('Create client error:', err);
    return NextResponse.json({ error: err.message || 'Failed to create client' }, { status: 400 });
  }
}

export async function PATCH(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const id = Number(body?.id);
    if (!id) return NextResponse.json({ error: 'Client ID is required.' }, { status: 400 });

    const existing = await query(
      session.userId
        ? 'SELECT * FROM clients WHERE id = ? AND created_by = ? LIMIT 1'
        : 'SELECT * FROM clients WHERE id = ? LIMIT 1',
      session.userId ? [id, session.userId] : [id]
    );
    if (!existing[0]) return NextResponse.json({ error: 'Client not found.' }, { status: 404 });

    const cur = existing[0];
    const clientName = body?.clientName !== undefined ? String(body.clientName).trim().slice(0, 150) : cur.client_name;
    const companyName = body?.companyName !== undefined ? String(body.companyName || '').trim().slice(0, 180) || null : cur.company_name;
    const email = body?.email !== undefined ? String(body.email || '').trim().toLowerCase().slice(0, 190) : cur.email;
    const secondaryEmails = body?.secondaryEmails !== undefined ? String(body.secondaryEmails || '').trim() || null : cur.secondary_emails;
    const phone = body?.phone !== undefined ? String(body.phone || '').trim().slice(0, 40) || null : cur.phone;
    const notes = body?.notes !== undefined ? String(body.notes || '').trim() || null : cur.notes;

    await query(
      `UPDATE clients
       SET client_name = ?, company_name = ?, email = ?, secondary_emails = ?, phone = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? ${session.userId ? 'AND created_by = ?' : ''}`,
      session.userId
        ? [clientName, companyName, email, secondaryEmails, phone, notes, id, session.userId]
        : [clientName, companyName, email, secondaryEmails, phone, notes, id]
    );

    const updated = await query(
      `SELECT c.id, c.client_name, c.company_name, c.email, c.secondary_emails, c.phone, c.notes, c.updated_at,
              COUNT(p.id) AS project_count,
              COALESCE(SUM(CASE WHEN p.status IN ('In Progress', 'Pending Client Approval') THEN 1 ELSE 0 END), 0) AS active_project_count
       FROM clients c
       LEFT JOIN projects p ON p.client_id = c.id AND p.is_archived = 0
       WHERE c.id = ? ${session.userId ? 'AND c.created_by = ?' : ''}
       GROUP BY c.id`,
      session.userId ? [id, session.userId] : [id]
    );

    return NextResponse.json({ ok: true, client: updated[0] || null });
  } catch (err) {
    console.error('Update client error:', err);
    return NextResponse.json({ error: err.message || 'Failed to update client' }, { status: 400 });
  }
}

export async function DELETE(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const id = Number(searchParams.get('id'));
  if (!id) return NextResponse.json({ error: 'Client ID is required.' }, { status: 400 });

  await query(
    session.userId
      ? 'DELETE FROM clients WHERE id = ? AND created_by = ?'
      : 'DELETE FROM clients WHERE id = ?',
    session.userId ? [id, session.userId] : [id]
  );
  return NextResponse.json({ ok: true, id });
}
