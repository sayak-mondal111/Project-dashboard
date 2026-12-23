import { getDbConfig, query } from './db';

/**
 * Automatically marks any open task linked to a Gmail message ID (`[mail:<id>]` in notes)
 * as Completed when the user replies to that email thread.
 */
export async function autoCompleteTasksForMessage({ userId = null, gmailMessageId = '' }) {
  const cleanId = String(gmailMessageId || '').trim();
  if (!cleanId || !getDbConfig().configured) return 0;

  try {
    const marker = `%[mail:${cleanId}]%`;
    const userClause = userId ? 'AND created_by = ?' : '';
    const params = userId ? [marker, userId] : [marker];

    const matched = await query(
      `SELECT id FROM tasks WHERE status <> 'Completed' AND notes LIKE ? ${userClause}`,
      params
    );
    if (!matched || matched.length === 0) return 0;

    await query(
      `UPDATE tasks
       SET status = 'Completed',
           updated_at = CURRENT_TIMESTAMP
       WHERE status <> 'Completed' AND notes LIKE ? ${userClause}`,
      params
    );

    return matched.length;
  } catch (err) {
    console.error('autoCompleteTasksForMessage error:', err?.message);
    return 0;
  }
}

/**
 * Automatically escalates open task priorities based on due date:
 * - Overdue (due_date < today) -> 'Urgent'
 * - Due today or tomorrow (due_date <= today + 1) -> at least 'High'
 */
export async function autoEscalateTaskPriorities(userId = null) {
  const dbCfg = getDbConfig();
  if (!dbCfg.configured) return { overdueEscalated: 0, upcomingEscalated: 0 };

  const userClause = userId ? 'AND created_by = ?' : '';
  const params = userId ? [userId] : [];
  const tomorrowExpr =
    dbCfg.dialect === 'mysql' ? 'DATE_ADD(CURDATE(), INTERVAL 1 DAY)' : "(CURRENT_DATE + INTERVAL '1 day')::date";
  const todayExpr = dbCfg.dialect === 'mysql' ? 'CURDATE()' : 'CURRENT_DATE';

  try {
    await query(
      `UPDATE tasks
       SET priority = 'Urgent',
           updated_at = CURRENT_TIMESTAMP
       WHERE status <> 'Completed'
         AND due_date IS NOT NULL
         AND due_date < ${todayExpr}
         AND priority <> 'Urgent'
         ${userClause}`,
      params
    );

    await query(
      `UPDATE tasks
       SET priority = 'High',
           updated_at = CURRENT_TIMESTAMP
       WHERE status <> 'Completed'
         AND due_date IS NOT NULL
         AND due_date >= ${todayExpr}
         AND due_date <= ${tomorrowExpr}
         AND priority IN ('Low', 'Medium')
         ${userClause}`,
      params
    );
  } catch (err) {
    // Non-fatal priority escalation failure
    console.error('autoEscalateTaskPriorities error:', err?.message);
  }
}
