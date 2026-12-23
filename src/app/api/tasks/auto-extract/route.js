import { NextResponse } from 'next/server';
import { listAllTasks } from '@/app/api/tasks/route';
import { getDbConfig, query } from '@/lib/db';
import { extractTaskFromEmailWithGemini, getGeminiConfig } from '@/lib/gemini';
import { getSessionFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  if (!getDbConfig().configured) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 400 });
  }
  if (!getGeminiConfig().configured) {
    return NextResponse.json({ error: 'GEMINI_API_KEY is not configured.' }, { status: 400 });
  }

  try {
    const userId = session.userId || null;
    const userEmails = Array.from(
      new Set([session.gmailAddress, session.email].filter(Boolean).map((e) => String(e).toLowerCase()))
    );

    if (userEmails.length === 0) {
      return NextResponse.json({ error: 'No email address associated with this account.' }, { status: 400 });
    }

    // 1. Load pending/in-progress email work items strictly for this user
    const placeholders = userEmails.map(() => '?').join(', ');
    const pendingMails = await query(
      `SELECT gmail_message_id, sender_name, sender_email, subject, snippet, project_label, note, work_status
       FROM email_work_items
       WHERE LOWER(user_email) IN (${placeholders})
         AND work_status IN ('pending', 'in_progress')
       ORDER BY updated_at DESC
       LIMIT 20`,
      userEmails
    );

    if (pendingMails.length === 0) {
      const tasks = await listAllTasks(userId);
      return NextResponse.json({
        ok: true,
        createdCount: 0,
        skippedCount: 0,
        message: 'No pending Gmail work items found. Open Gmail Inbox first to sync emails.',
        tasks,
      });
    }

    // 2. Load this user's active projects & existing tasks (for deduplication)
    const userProjects = await query(
      userId
        ? 'SELECT id, name FROM projects WHERE is_archived = 0 AND created_by = ? ORDER BY name ASC'
        : 'SELECT id, name FROM projects WHERE is_archived = 0 ORDER BY name ASC',
      userId ? [userId] : []
    );

    const existingTasks = await query(
      userId
        ? 'SELECT title, notes FROM tasks WHERE created_by = ?'
        : 'SELECT title, notes FROM tasks',
      userId ? [userId] : []
    );

    const existingNotesBlob = existingTasks.map((t) => String(t.notes || '')).join('\n');
    const existingTitleSet = new Set(existingTasks.map((t) => String(t.title || '').trim().toLowerCase()));

    const projectByLower = new Map(userProjects.map((p) => [String(p.name || '').trim().toLowerCase(), p.id]));
    const projectNames = userProjects.map((p) => p.name);

    const getOrCreateFallbackProject = async () => {
      const fallbackName = 'General Email Tasks';
      const existing = projectByLower.get(fallbackName.toLowerCase());
      if (existing) return existing;
      await query(
        "INSERT INTO projects (name, status, priority, created_by) VALUES (?, 'In Progress', 'Medium', ?)",
        [fallbackName, userId]
      );
      const created = await query(
        userId
          ? 'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) AND created_by = ? ORDER BY id DESC LIMIT 1'
          : 'SELECT id FROM projects WHERE LOWER(name) = LOWER(?) ORDER BY id DESC LIMIT 1',
        userId ? [fallbackName, userId] : [fallbackName]
      );
      const id = created[0]?.id || 0;
      if (id) projectByLower.set(fallbackName.toLowerCase(), id);
      return id;
    };

    let createdCount = 0;
    let skippedCount = 0;

    for (const mail of pendingMails) {
      if (createdCount >= 10) break;
      const marker = `[mail:${mail.gmail_message_id}]`;
      if (existingNotesBlob.includes(marker)) {
        skippedCount += 1;
        continue;
      }

      try {
        const extracted = await extractTaskFromEmailWithGemini({
          email: {
            from: mail.sender_name ? `${mail.sender_name} <${mail.sender_email || ''}>` : mail.sender_email || '',
            subject: mail.subject || '(No Subject)',
            snippet: mail.snippet || '',
            bodyText: [mail.snippet, mail.note].filter(Boolean).join('\n'),
          },
          projectNames,
        });

        const cleanTitle = String(extracted.title || mail.subject || 'Follow up on email').trim().slice(0, 220);
        if (existingTitleSet.has(cleanTitle.toLowerCase())) {
          skippedCount += 1;
          continue;
        }

        // Resolve project ID strictly within this user's projects
        let projectId = 0;
        const labelKey = String(mail.project_label || '').trim().toLowerCase();
        const suggestedKey = String(extracted.suggestedProjectName || '').trim().toLowerCase();
        if (labelKey && projectByLower.has(labelKey)) {
          projectId = projectByLower.get(labelKey);
        } else if (suggestedKey && projectByLower.has(suggestedKey)) {
          projectId = projectByLower.get(suggestedKey);
        } else if (userProjects[0]?.id) {
          projectId = userProjects[0].id;
        } else {
          projectId = await getOrCreateFallbackProject();
        }

        if (!projectId) {
          skippedCount += 1;
          continue;
        }

        const textForStatus = `${mail.subject || ''} ${mail.snippet || ''} ${cleanTitle}`.toLowerCase();
        const status = /approv|feedback|review|sign[- ]?off/.test(textForStatus) ? 'On Hold' : 'Pending';
        const notes = `${marker} Auto-extracted from ${mail.sender_email || mail.sender_name || 'Gmail'}`;

        await query(
          `INSERT INTO tasks (project_id, title, description, assigned_to, priority, due_date, status, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            projectId,
            cleanTitle,
            extracted.description || mail.snippet || null,
            extracted.assignedTo || null,
            extracted.priority || 'Medium',
            extracted.dueDate || null,
            status,
            notes,
            userId,
          ]
        );

        existingTitleSet.add(cleanTitle.toLowerCase());
        createdCount += 1;
      } catch (err) {
        console.error('Auto-extract task skipped item:', err?.message);
        skippedCount += 1;
      }
    }

    const tasks = await listAllTasks(userId);
    return NextResponse.json({
      ok: true,
      createdCount,
      skippedCount,
      message:
        createdCount > 0
          ? `Extracted ${createdCount} new task${createdCount === 1 ? '' : 's'} from your pending Gmail emails.`
          : 'All pending Gmail emails already have matching tasks.',
      tasks,
    });
  } catch (err) {
    console.error('Auto-extract tasks error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to extract tasks from Gmail.' }, { status: 400 });
  }
}
