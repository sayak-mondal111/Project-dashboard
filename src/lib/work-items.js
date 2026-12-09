import { getDbConfig, query } from './db';

export const VALID_WORK_STATUSES = ['pending', 'in_progress', 'completed', 'ignored'];

export async function listWorkItems(userEmail) {
  const dbConfig = getDbConfig();
  if (!dbConfig.configured || !userEmail) {
    return [];
  }

  try {
    const rows = await query(
      `SELECT gmail_message_id, gmail_thread_id, sender_name, sender_email, subject, snippet,
              work_status, project_label, note, updated_at, completed_at
       FROM email_work_items
       WHERE user_email = ?
       ORDER BY updated_at DESC`,
      [String(userEmail).toLowerCase()]
    );
    return rows;
  } catch {
    return [];
  }
}

export async function upsertWorkItem({
  userEmail,
  gmailMessageId,
  gmailThreadId = null,
  senderName = null,
  senderEmail = null,
  subject = null,
  snippet = null,
  workStatus,
  projectLabel,
  note = null,
}) {
  const dbConfig = getDbConfig();
  if (!dbConfig.configured) {
    throw new Error('Database is not configured.');
  }
  if (!userEmail || !gmailMessageId) {
    throw new Error('userEmail and gmailMessageId are required.');
  }

  const normalizedEmail = String(userEmail).toLowerCase();

  const existing = await query(
    'SELECT id, work_status, project_label, note FROM email_work_items WHERE user_email = ? AND gmail_message_id = ? LIMIT 1',
    [normalizedEmail, gmailMessageId]
  );

  const fallbackStatus = existing[0]?.work_status || 'ignored';
  const status =
    workStatus && VALID_WORK_STATUSES.includes(workStatus) ? workStatus : fallbackStatus;
  const completedAtExpr = status === 'completed' ? 'CURRENT_TIMESTAMP' : 'NULL';

  if (existing[0]) {
    const finalNote = note !== null && note !== undefined ? note : existing[0].note;
    const finalProjectLabel =
      projectLabel !== undefined ? projectLabel : existing[0].project_label;
    await query(
      `UPDATE email_work_items
       SET work_status = ?,
           project_label = ?,
           note = ?,
           gmail_thread_id = COALESCE(?, gmail_thread_id),
           sender_name = COALESCE(?, sender_name),
           sender_email = COALESCE(?, sender_email),
           subject = COALESCE(?, subject),
           snippet = COALESCE(?, snippet),
           completed_at = ${completedAtExpr},
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        status,
        finalProjectLabel,
        finalNote,
        gmailThreadId,
        senderName,
        senderEmail,
        subject,
        snippet,
        existing[0].id,
      ]
    );
  } else {
    const finalProjectLabel = projectLabel !== undefined ? projectLabel : null;
    await query(
      `INSERT INTO email_work_items
        (user_email, gmail_message_id, gmail_thread_id, sender_name, sender_email, subject, snippet, work_status, project_label, note, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${completedAtExpr})`,
      [
        normalizedEmail,
        gmailMessageId,
        gmailThreadId,
        senderName,
        senderEmail,
        subject,
        snippet,
        status,
        finalProjectLabel,
        note,
      ]
    );
  }

  try {
    const mappedResponseStatus = status === 'completed' ? 'replied' : 'pending_reply';
    await query(
      'UPDATE emails SET response_status = ?, updated_at = CURRENT_TIMESTAMP WHERE gmail_message_id = ?',
      [mappedResponseStatus, gmailMessageId]
    );
  } catch {
    // Non-fatal if emails table has no matching row
  }

  const savedRows = await query(
    `SELECT gmail_message_id, gmail_thread_id, sender_name, sender_email, subject, snippet,
            work_status, project_label, note, updated_at, completed_at
     FROM email_work_items
     WHERE user_email = ? AND gmail_message_id = ?
     LIMIT 1`,
    [normalizedEmail, gmailMessageId]
  );

  return savedRows[0] || null;
}

export async function deleteWorkItem(userEmail, gmailMessageId) {
  const dbConfig = getDbConfig();
  if (!dbConfig.configured || !userEmail || !gmailMessageId) return;
  await query(
    'DELETE FROM email_work_items WHERE user_email = ? AND gmail_message_id = ?',
    [String(userEmail).toLowerCase(), gmailMessageId]
  );
}
