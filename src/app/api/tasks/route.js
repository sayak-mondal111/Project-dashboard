import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { getSessionFromRequest } from '@/lib/session';
import { autoEscalateTaskPriorities } from '@/lib/task-automation';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = ['Pending', 'In Progress', 'Completed', 'On Hold'];
const VALID_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export async function listAllTasks(userId = null) {
  if (!getDbConfig().configured) return [];
  await autoEscalateTaskPriorities(userId);
  const userClause = userId ? 'WHERE t.created_by = ?' : '';
  const params = userId ? [userId] : [];
  try {
    return await query(
      `SELECT t.id, t.project_id, t.source_email_id, t.title, t.description, t.assigned_to,
              t.priority, t.due_date, t.status, t.notes, t.updated_at,
              p.name AS project_name,
              c.client_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN clients c ON c.id = p.client_id
       ${userClause}
       ORDER BY
         CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END ASC,
         t.due_date ASC NULLS LAST,
         t.updated_at DESC`,
      params
    );
  } catch {
    try {
      // MySQL-compatible fallback without NULLS LAST
      return await query(
        `SELECT t.id, t.project_id, t.source_email_id, t.title, t.description, t.assigned_to,
                t.priority, t.due_date, t.status, t.notes, t.updated_at,
                p.name AS project_name,
                c.client_name
         FROM tasks t
         JOIN projects p ON p.id = t.project_id
         LEFT JOIN clients c ON c.id = p.client_id
         ${userClause}
         ORDER BY t.updated_at DESC`,
        params
      );
    } catch {
      return [];
    }
  }
}

export async function GET(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const tasks = await listAllTasks(session.userId || null);
  return NextResponse.json({ tasks });
}

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const title = String(body?.title || '').trim().slice(0, 220);
    if (!title) return NextResponse.json({ error: 'Task title is required.' }, { status: 400 });

    let projectId = Number(body?.projectId || 0);
    if (projectId && session.userId) {
      const ownCheck = await query(
        'SELECT id FROM projects WHERE id = ? AND created_by = ? LIMIT 1',
        [projectId, session.userId]
      );
      if (!ownCheck[0]) {
        return NextResponse.json({ error: 'Selected project not found.' }, { status: 404 });
      }
    }

    if (!projectId && body?.projectName) {
      const pName = String(body.projectName).trim();
      const found = await query(
        session.userId
          ? 'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) AND is_archived = 0 AND created_by = ? LIMIT 1'
          : 'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) AND is_archived = 0 LIMIT 1',
        session.userId ? [pName, session.userId] : [pName]
      );
      if (found[0]) {
        projectId = found[0].id;
      } else if (pName) {
        await query(
          "INSERT INTO projects (name, status, priority, created_by) VALUES (?, 'In Progress', 'Medium', ?)",
          [pName, session.userId || null]
        );
        const createdP = await query(
          session.userId
            ? 'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) AND created_by = ? ORDER BY id DESC LIMIT 1'
            : 'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) ORDER BY id DESC LIMIT 1',
          session.userId ? [pName, session.userId] : [pName]
        );
        projectId = createdP[0]?.id || 0;
      }
    }

    if (!projectId) {
      return NextResponse.json({ error: 'Please select or enter a project.' }, { status: 400 });
    }

    const description = body?.description ? String(body.description).trim() : null;
    const assignedTo = body?.assignedTo ? String(body.assignedTo).trim().slice(0, 120) : null;
    const priority = VALID_PRIORITIES.includes(body?.priority) ? body.priority : 'Medium';
    const status = VALID_STATUSES.includes(body?.status) ? body.status : 'Pending';
    const dueDate = body?.dueDate ? String(body.dueDate).trim() : null;
    const notes = body?.notes ? String(body.notes).trim() : null;

    await query(
      `INSERT INTO tasks (project_id, title, description, assigned_to, priority, due_date, status, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [projectId, title, description, assignedTo, priority, dueDate || null, status, notes, session.userId || null]
    );

    const rows = await query(
      `SELECT t.id, t.project_id, t.source_email_id, t.title, t.description, t.assigned_to,
              t.priority, t.due_date, t.status, t.notes, t.updated_at,
              p.name AS project_name, c.client_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE t.project_id = ? AND t.title = ? ${session.userId ? 'AND t.created_by = ?' : ''}
       ORDER BY t.id DESC
       LIMIT 1`,
      session.userId ? [projectId, title, session.userId] : [projectId, title]
    );

    return NextResponse.json({ ok: true, task: rows[0] || null });
  } catch (err) {
    console.error('Create task error:', err);
    return NextResponse.json({ error: err.message || 'Failed to create task' }, { status: 400 });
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
    if (!id) return NextResponse.json({ error: 'Task ID is required.' }, { status: 400 });

    const existing = await query(
      session.userId
        ? 'SELECT * FROM tasks WHERE id = ? AND created_by = ? LIMIT 1'
        : 'SELECT * FROM tasks WHERE id = ? LIMIT 1',
      session.userId ? [id, session.userId] : [id]
    );
    if (!existing[0]) return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
    const cur = existing[0];

    const projectId = body?.projectId ? Number(body.projectId) : cur.project_id;
    const title = body?.title !== undefined ? String(body.title).trim().slice(0, 220) : cur.title;
    const description = body?.description !== undefined ? String(body.description || '').trim() || null : cur.description;
    const assignedTo = body?.assignedTo !== undefined ? String(body.assignedTo || '').trim().slice(0, 120) || null : cur.assigned_to;
    const priority = body?.priority && VALID_PRIORITIES.includes(body.priority) ? body.priority : cur.priority;
    const status = body?.status && VALID_STATUSES.includes(body.status) ? body.status : cur.status;
    const dueDate = body?.dueDate !== undefined ? body.dueDate || null : cur.due_date;
    const notes = body?.notes !== undefined ? String(body.notes || '').trim() || null : cur.notes;

    await query(
      `UPDATE tasks
       SET project_id = ?, title = ?, description = ?, assigned_to = ?, priority = ?,
           due_date = ?, status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? ${session.userId ? 'AND created_by = ?' : ''}`,
      session.userId
        ? [projectId, title, description, assignedTo, priority, dueDate, status, notes, id, session.userId]
        : [projectId, title, description, assignedTo, priority, dueDate, status, notes, id]
    );

    const rows = await query(
      `SELECT t.id, t.project_id, t.source_email_id, t.title, t.description, t.assigned_to,
              t.priority, t.due_date, t.status, t.notes, t.updated_at,
              p.name AS project_name, c.client_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN clients c ON c.id = p.client_id
       WHERE t.id = ? ${session.userId ? 'AND t.created_by = ?' : ''}
       LIMIT 1`,
      session.userId ? [id, session.userId] : [id]
    );

    return NextResponse.json({ ok: true, task: rows[0] || null });
  } catch (err) {
    console.error('Update task error:', err);
    return NextResponse.json({ error: err.message || 'Failed to update task' }, { status: 400 });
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
  if (!id) return NextResponse.json({ error: 'Task ID is required.' }, { status: 400 });

  await query(
    session.userId
      ? 'DELETE FROM tasks WHERE id = ? AND created_by = ?'
      : 'DELETE FROM tasks WHERE id = ?',
    session.userId ? [id, session.userId] : [id]
  );
  return NextResponse.json({ ok: true, id });
}
