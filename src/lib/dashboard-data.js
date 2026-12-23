import { getDbConfig, query } from './db';
import { autoEscalateTaskPriorities } from './task-automation';

export const ALL_PROJECT_STATUSES = [
  'Not Started',
  'In Progress',
  'On Hold',
  'Pending Client Approval',
  'Completed',
  'Cancelled',
];

const APPROVAL_CATEGORIES = [
  'Content Approval',
  'Design Approval',
  'Access / Credentials',
  'Budget Approval',
  'Client Feedback',
  'Other Dependencies',
];

const BLOCKER_CATEGORIES = [
  'Client Response Pending',
  'Development Issues',
  'Access Required',
  'Content Pending',
  'Internal Approval',
  'Resource Availability',
  'Other Issues',
];

const MILESTONE_STAGES = [
  'Planning',
  'Design',
  'Development',
  'Content',
  'Testing',
  'Client Review',
  'Final Delivery',
  'Launch',
];

function classifyApprovalCategory(text = '') {
  const lower = String(text).toLowerCase();
  if (lower.includes('content') || lower.includes('blog') || lower.includes('copy') || lower.includes('text')) return 'Content Approval';
  if (lower.includes('design') || lower.includes('ui') || lower.includes('ux') || lower.includes('logo') || lower.includes('mockup')) return 'Design Approval';
  if (lower.includes('access') || lower.includes('credential') || lower.includes('login') || lower.includes('password') || lower.includes('dns')) return 'Access / Credentials';
  if (lower.includes('budget') || lower.includes('invoice') || lower.includes('quote') || lower.includes('payment') || lower.includes('cost')) return 'Budget Approval';
  if (lower.includes('feedback') || lower.includes('review') || lower.includes('approve') || lower.includes('approval')) return 'Client Feedback';
  return 'Other Dependencies';
}

function daysBetween(dateInput, now = new Date()) {
  if (!dateInput) return 0;
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.max(0, Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)));
}

function toDateOnly(d) {
  if (!d) return null;
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return null;
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

/**
 * Deterministic, transparent Project Health calculation:
 * - Completed: status === 'Completed'
 * - On Hold: status === 'On Hold' || status === 'Cancelled'
 * - Critical: overdueTasks >= 2 OR openCriticalBlockers > 0 OR (expected_completion_date < today && progress < 100)
 * - At Risk: overdueTasks === 1 OR openBlockers > 0 OR status === 'Pending Client Approval' OR pendingApprovals > 0
 * - Healthy / On Track: otherwise
 */
function computeProjectHealth(project, stats, today) {
  if (project.status === 'Completed') return 'Completed';
  if (project.status === 'On Hold' || project.status === 'Cancelled') return 'On Hold';

  const due = toDateOnly(project.expected_completion_date);
  const isPastDue = due && due < today;
  const twoDaysFromNow = new Date(today);
  twoDaysFromNow.setDate(twoDaysFromNow.getDate() + 2);
  const isDueWithin48hAndBehind = due && due <= twoDaysFromNow && stats.progressPct < 70;

  if (
    stats.overdueTasks >= 2 ||
    stats.criticalBlockers > 0 ||
    (isPastDue && stats.progressPct < 100) ||
    isDueWithin48hAndBehind ||
    stats.longPendingApprovals > 0
  ) {
    return 'Critical';
  }

  if (
    stats.overdueTasks === 1 ||
    stats.openBlockers > 0 ||
    project.status === 'Pending Client Approval' ||
    stats.pendingApprovals > 0
  ) {
    return 'At Risk';
  }

  return 'Healthy / On Track';
}

export function getDefaultDashboardData() {
  return {
    connected: false,
    gmailConnected: false,
    error: null,
    kpis: {
      totalActiveProjects: 0,
      overdueTasks: 0,
      pendingClientApprovals: 0,
      atRiskProjects: 0,
      completedProjects: 0,
      upcomingDeadlines: 0,
    },
    chartData: {
      projectHealth: {
        labels: ['Healthy / On Track', 'At Risk', 'Critical', 'On Hold', 'Completed'],
        counts: [0, 0, 0, 0, 0],
      },
      deadlineTasks: {
        labels: ['Overdue', 'Due Today', 'Due Tomorrow', 'Due Within 7 Days', 'Upcoming'],
        counts: [0, 0, 0, 0, 0],
      },
      pendingApprovals: {
        labels: APPROVAL_CATEGORIES,
        counts: APPROVAL_CATEGORIES.map(() => 0),
      },
      teamWorkload: {
        labels: [],
        completed: [],
        inProgress: [],
        pending: [],
        overdue: [],
        totals: [],
      },
    },
    deadlineTaskList: [],
    pendingApprovalList: [],
    milestoneTracking: [],
    blockerAnalysis: {
      categories: BLOCKER_CATEGORIES.map((c) => ({ category: c, count: 0 })),
      items: [],
    },
    clientCommunication: [],
    pmActionCenter: [],
    reminders: [],
    recentEmails: [],
    activeProjects: [],
    filterOptions: {
      projects: [],
      clients: [],
      members: [],
    },
  };
}

export async function fetchDashboardData(
  { from, to, status, q, projectId, clientId, member } = {},
  { session = null, fallbackTokenCookie = null } = {}
) {
  const dbCfg = getDbConfig();
  const base = getDefaultDashboardData();
  const userEmail = session?.email || '';

  if (!dbCfg.configured) {
    return { ...base, error: 'Database is not configured. Add DATABASE_URL in .env.local.' };
  }

  try {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const in7Days = new Date(today);
    in7Days.setDate(in7Days.getDate() + 7);

    const userId = session?.userId || null;
    await autoEscalateTaskPriorities(userId);
    const projectUserFilter = userId ? 'AND p.created_by = ?' : '';
    const clientUserFilter = userId ? 'WHERE created_by = ?' : '';
    const taskUserFilter = userId ? 'WHERE t.created_by = ?' : '';
    const userIdParams = userId ? [userId] : [];

    // 1. Fetch core tables in parallel
    const [projectsRows, clientsRows, tasksRows, workItemsRows, emailsRows, milestonesRows, blockersRows] =
      await Promise.all([
        query(
          `SELECT p.id, p.client_id, p.name, p.category, p.status, p.priority, p.start_date, p.expected_completion_date, p.assigned_members, p.is_archived,
                  c.client_name AS client_name, c.email AS client_email
           FROM projects p
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE COALESCE(p.is_archived, 0) = 0 ${projectUserFilter}
           ORDER BY p.updated_at DESC`,
          userIdParams
        ),
        query(
          `SELECT id, client_name AS name, company_name, email, phone FROM clients ${clientUserFilter} ORDER BY client_name ASC`,
          userIdParams
        ),
        query(
          `SELECT t.id, t.project_id, t.title, t.description, t.assigned_to, t.priority, t.due_date, t.status, t.notes, t.created_at, t.updated_at,
                  p.name AS project_name, c.client_name AS client_name
           FROM tasks t
           LEFT JOIN projects p ON p.id = t.project_id
           LEFT JOIN clients c ON c.id = p.client_id
           ${taskUserFilter}
           ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC`,
          userIdParams
        ),
        query(
          `SELECT id, gmail_message_id, gmail_thread_id, sender_name, sender_email, subject, snippet, work_status, project_label, note, updated_at, completed_at
           FROM email_work_items
           ${userEmail ? 'WHERE user_email = ?' : ''}
           ORDER BY updated_at DESC
           LIMIT 300`,
          userEmail ? [userEmail] : []
        ),
        query(
          `SELECT id, subject, sender_name, sender_email, direction, created_at
           FROM emails
           ORDER BY created_at DESC
           LIMIT 500`
        ),
        query(
          `SELECT id, project_id, name, stage_order, status, due_date, completed_at
           FROM project_milestones
           ORDER BY project_id, stage_order ASC, id ASC`
        ).catch(() => []),
        query(
          `SELECT b.id, b.project_id, b.category, b.title, b.description, b.responsible_person, b.severity, b.status, b.opened_at,
                  p.name AS project_name
           FROM project_blockers b
           LEFT JOIN projects p ON p.id = b.project_id
           WHERE b.status != 'Resolved'
           ORDER BY b.opened_at ASC`
        ).catch(() => []),
      ]);

    // Build filter options before filtering
    const memberSet = new Set();
    for (const p of projectsRows) {
      if (p.assigned_members) {
        String(p.assigned_members)
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean)
          .forEach((m) => memberSet.add(m));
      }
    }
    for (const t of tasksRows) {
      if (t.assigned_to) memberSet.add(String(t.assigned_to).trim());
    }

    const filterOptions = {
      projects: projectsRows.map((p) => ({ id: p.id, name: p.name })),
      clients: clientsRows.map((c) => ({ id: c.id, name: c.name })),
      members: Array.from(memberSet).sort(),
    };

    // Apply filters
    const searchLower = q ? String(q).trim().toLowerCase() : '';
    const fromDate = from ? toDateOnly(from) : null;
    const toDate = to ? toDateOnly(to) : null;

    const filteredProjects = projectsRows.filter((p) => {
      if (status && status !== 'All' && p.status !== status) return false;
      if (projectId && String(p.id) !== String(projectId)) return false;
      if (clientId && String(p.client_id) !== String(clientId)) return false;
      if (member) {
        const members = String(p.assigned_members || '').toLowerCase();
        if (!members.includes(String(member).toLowerCase())) return false;
      }
      if (fromDate && p.start_date && toDateOnly(p.start_date) < fromDate) return false;
      if (toDate && p.expected_completion_date && toDateOnly(p.expected_completion_date) > toDate) return false;
      if (searchLower) {
        const hay = `${p.name} ${p.client_name || ''} ${p.assigned_members || ''}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    const filteredProjectIds = new Set(filteredProjects.map((p) => String(p.id)));
    const selectedProjectNames = new Set(
      filteredProjects.map((p) => String(p.name || '').trim().toLowerCase()).filter(Boolean)
    );
    const isProjectFiltered = Boolean(projectId || clientId || q);

    const filteredWorkItems = isProjectFiltered
      ? workItemsRows.filter((w) => {
          const label = String(w.project_label || '').trim().toLowerCase();
          if (label && selectedProjectNames.has(label)) return true;
          const hay = `${w.subject || ''} ${w.snippet || ''}`.toLowerCase();
          for (const name of selectedProjectNames) {
            if (hay.includes(name)) return true;
          }
          return false;
        })
      : workItemsRows;

    const filteredTasks = tasksRows.filter((t) => {
      if (projectId && String(t.project_id) !== String(projectId)) return false;
      if (clientId && t.project_id && !filteredProjectIds.has(String(t.project_id))) return false;
      if (member && String(t.assigned_to || '').toLowerCase() !== String(member).toLowerCase()) return false;
      if (fromDate && t.due_date && toDateOnly(t.due_date) < fromDate) return false;
      if (toDate && t.due_date && toDateOnly(t.due_date) > toDate) return false;
      if (searchLower) {
        const hay = `${t.title} ${t.project_name || ''} ${t.assigned_to || ''}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    // 2. Per-project stats & Health
    const tasksByProject = new Map();
    for (const t of filteredTasks) {
      const pid = String(t.project_id || '');
      if (!tasksByProject.has(pid)) tasksByProject.set(pid, []);
      tasksByProject.get(pid).push(t);
    }

    const milestonesByProject = new Map();
    for (const m of milestonesRows) {
      const pid = String(m.project_id || '');
      if (!milestonesByProject.has(pid)) milestonesByProject.set(pid, []);
      milestonesByProject.get(pid).push(m);
    }

    const blockersByProject = new Map();
    for (const b of blockersRows) {
      const pid = String(b.project_id || '');
      if (!blockersByProject.has(pid)) blockersByProject.set(pid, []);
      blockersByProject.get(pid).push(b);
    }

    const healthCounts = {
      'Healthy / On Track': 0,
      'At Risk': 0,
      Critical: 0,
      'On Hold': 0,
      Completed: 0,
    };

    let totalActiveProjects = 0;
    let completedProjects = 0;
    let atRiskProjects = 0;
    let upcomingDeadlines = 0;

    const activeProjects = [];
    const milestoneTracking = [];

    for (const p of filteredProjects) {
      const pid = String(p.id);
      const pTasks = tasksByProject.get(pid) || [];
      const pMilestones = milestonesByProject.get(pid) || [];
      const pBlockers = blockersByProject.get(pid) || [];

      const completedTasksCount = pTasks.filter((t) => t.status === 'Completed').length;
      const overdueTasksCount = pTasks.filter((t) => {
        if (t.status === 'Completed' || !t.due_date) return false;
        return toDateOnly(t.due_date) < today;
      }).length;
      const pendingApprovalsCount = pTasks.filter(
        (t) => t.status === 'Waiting on Client' || String(t.title || '').toLowerCase().includes('approval')
      ).length;
      const longPendingApprovalsCount = pTasks.filter(
        (t) => t.status === 'Waiting on Client' && daysBetween(t.updated_at || t.created_at, now) > 5
      ).length;

      let progressPct = 0;
      if (p.status === 'Completed') {
        progressPct = 100;
      } else if (pMilestones.length > 0) {
        const doneM = pMilestones.filter((m) => m.status === 'Completed').length;
        progressPct = Math.round((doneM / pMilestones.length) * 100);
      } else if (pTasks.length > 0) {
        progressPct = Math.round((completedTasksCount / pTasks.length) * 100);
      } else if (p.status === 'In Progress') {
        progressPct = 40;
      }

      const health = computeProjectHealth(
        p,
        {
          overdueTasks: overdueTasksCount,
          openBlockers: pBlockers.length,
          criticalBlockers: pBlockers.filter((b) => b.severity === 'Critical' || b.severity === 'High').length,
          pendingApprovals: pendingApprovalsCount,
          longPendingApprovals: longPendingApprovalsCount,
          progressPct,
        },
        today
      );

      healthCounts[health] = (healthCounts[health] || 0) + 1;

      if (p.status === 'Completed') {
        completedProjects += 1;
      } else if (p.status !== 'Cancelled') {
        totalActiveProjects += 1;
      }

      if (health === 'At Risk' || health === 'Critical') {
        atRiskProjects += 1;
      }

      if (p.expected_completion_date && p.status !== 'Completed') {
        const due = toDateOnly(p.expected_completion_date);
        if (due >= today && due <= in7Days) {
          upcomingDeadlines += 1;
        }
      }

      activeProjects.push({
        id: p.id,
        name: p.name,
        category: p.category || 'SEO',
        clientName: p.client_name || 'Unassigned',
        assignee: p.assigned_members || 'Unassigned',
        status: p.status,
        priority: p.priority,
        progressPct,
        startDate: p.start_date,
        dueDate: p.expected_completion_date,
        health,
      });

      if (p.status !== 'Completed' && p.status !== 'Cancelled') {
        const completedMilestones = pMilestones.filter((m) => m.status === 'Completed').map((m) => m.name);
        const pendingMilestones = pMilestones.filter((m) => m.status !== 'Completed').map((m) => m.name);
        milestoneTracking.push({
          projectId: p.id,
          projectName: p.name,
          progressPct,
          completedMilestones,
          pendingMilestones:
            pendingMilestones.length > 0
              ? pendingMilestones
              : pMilestones.length === 0
                ? MILESTONE_STAGES.slice(0, 4)
                : [],
          expectedCompletionDate: p.expected_completion_date,
          hasExplicitMilestones: pMilestones.length > 0,
        });
      }
    }

    // 3. Deadline & Task Management (Chart 2)
    let overdueTasks = 0;
    let dueToday = 0;
    let dueTomorrow = 0;
    let dueWithin7 = 0;
    let upcomingTasks = 0;

    const deadlineTaskList = [];
    for (const t of filteredTasks) {
      if (t.status === 'Completed') continue;
      const due = toDateOnly(t.due_date);
      let bucket = 'Upcoming';
      if (due) {
        if (due < today) {
          overdueTasks += 1;
          bucket = 'Overdue';
        } else if (due.getTime() === today.getTime()) {
          dueToday += 1;
          bucket = 'Due Today';
          upcomingDeadlines += 1;
        } else if (due.getTime() === tomorrow.getTime()) {
          dueTomorrow += 1;
          bucket = 'Due Tomorrow';
          upcomingDeadlines += 1;
        } else if (due <= in7Days) {
          dueWithin7 += 1;
          bucket = 'Due Within 7 Days';
          upcomingDeadlines += 1;
        } else {
          upcomingTasks += 1;
        }
      } else {
        upcomingTasks += 1;
      }

      deadlineTaskList.push({
        id: t.id,
        title: t.title,
        projectId: t.project_id,
        projectName: t.project_name || 'General',
        assignedTo: t.assigned_to || 'Unassigned',
        dueDate: t.due_date,
        priority: t.priority,
        status: t.status,
        bucket,
      });
    }

    // 4. Pending Client Approvals & Dependencies (Chart 3)
    const approvalCounts = Object.fromEntries(APPROVAL_CATEGORIES.map((c) => [c, 0]));
    const pendingApprovalList = [];

    for (const t of filteredTasks) {
      if (t.status === 'Waiting on Client') {
        const cat = classifyApprovalCategory(`${t.title} ${t.description || ''}`);
        approvalCounts[cat] += 1;
        pendingApprovalList.push({
          id: `task-${t.id}`,
          clientName: t.client_name || 'Client',
          projectName: t.project_name || 'General',
          pendingItem: t.title,
          category: cat,
          pendingSince: t.updated_at || t.created_at,
          daysPending: daysBetween(t.updated_at || t.created_at, now),
          status: t.status,
          href: '/tasks',
        });
      }
    }

    for (const w of workItemsRows) {
      if (w.work_status === 'pending' || w.work_status === 'in_progress') {
        const text = `${w.subject || ''} ${w.snippet || ''}`.toLowerCase();
        if (
          text.includes('approv') ||
          text.includes('feedback') ||
          text.includes('access') ||
          text.includes('credential') ||
          text.includes('review')
        ) {
          const cat = classifyApprovalCategory(`${w.subject} ${w.snippet}`);
          approvalCounts[cat] += 1;
          pendingApprovalList.push({
            id: `mail-${w.gmail_message_id}`,
            clientName: w.sender_name || w.sender_email || 'Client',
            projectName: w.project_label || 'Unmapped',
            pendingItem: w.subject || '(No Subject)',
            category: cat,
            pendingSince: w.updated_at,
            daysPending: daysBetween(w.updated_at, now),
            status: w.work_status === 'pending' ? 'Pending Reply' : 'In Progress',
            href: `/emails?open=${encodeURIComponent(w.gmail_message_id)}`,
          });
        }
      }
    }

    pendingApprovalList.sort((a, b) => b.daysPending - a.daysPending);

    // 5. Team Workload & Resource Utilization (Chart 4)
    const workloadMap = new Map();
    for (const t of filteredTasks) {
      const assignee = String(t.assigned_to || 'Unassigned').trim() || 'Unassigned';
      if (!workloadMap.has(assignee)) {
        workloadMap.set(assignee, { completed: 0, inProgress: 0, pending: 0, overdue: 0, total: 0 });
      }
      const entry = workloadMap.get(assignee);
      entry.total += 1;
      const due = toDateOnly(t.due_date);
      if (t.status === 'Completed') {
        entry.completed += 1;
      } else if (due && due < today) {
        entry.overdue += 1;
      } else if (t.status === 'In Progress') {
        entry.inProgress += 1;
      } else {
        entry.pending += 1;
      }
    }

    const workloadEntries = Array.from(workloadMap.entries()).sort((a, b) => b[1].total - a[1].total);

    // 6. Blocker Analysis
    const blockerCounts = Object.fromEntries(BLOCKER_CATEGORIES.map((c) => [c, 0]));
    const blockerItems = [];
    for (const b of blockersRows) {
      if (projectId && String(b.project_id) !== String(projectId)) continue;
      const cat = BLOCKER_CATEGORIES.includes(b.category) ? b.category : 'Other Issues';
      blockerCounts[cat] += 1;
      blockerItems.push({
        id: b.id,
        projectName: b.project_name || 'Project',
        category: cat,
        title: b.title,
        responsiblePerson: b.responsible_person || 'Unassigned',
        severity: b.severity,
        daysPending: daysBetween(b.opened_at, now),
      });
    }

    // 7. Client Communication Performance
    const commMap = new Map();
    for (const c of clientsRows) {
      if (clientId && String(c.id) !== String(clientId)) continue;
      const key = String(c.email || c.name).toLowerCase();
      commMap.set(key, {
        clientId: c.id,
        clientName: c.name,
        email: c.email,
        incoming: 0,
        outgoing: 0,
        pendingReplies: 0,
        unanswered: 0,
        lastCommunicationDate: null,
      });
    }

    for (const e of emailsRows) {
      const senderKey = String(e.sender_email || '').toLowerCase();
      const target = commMap.get(senderKey);
      if (target) {
        if (e.direction === 'outbound') target.outgoing += 1;
        else target.incoming += 1;
        const dt = e.created_at ? new Date(e.created_at) : null;
        if (dt && (!target.lastCommunicationDate || dt > new Date(target.lastCommunicationDate))) {
          target.lastCommunicationDate = e.created_at;
        }
      }
    }

    for (const w of workItemsRows) {
      const senderKey = String(w.sender_email || '').toLowerCase();
      const target = commMap.get(senderKey);
      if (target) {
        if (w.work_status === 'pending') target.pendingReplies += 1;
        if (!target.lastCommunicationDate || new Date(w.updated_at) > new Date(target.lastCommunicationDate)) {
          target.lastCommunicationDate = w.updated_at;
        }
      }
    }

    const clientCommunication = Array.from(commMap.values())
      .filter((c) => c.incoming > 0 || c.outgoing > 0 || c.pendingReplies > 0)
      .sort((a, b) => b.pendingReplies - a.pendingReplies || b.incoming - a.incoming)
      .slice(0, 12);

    // 8. Recent Emails Requiring Action (from filteredWorkItems)
    const recentEmails = filteredWorkItems
      .filter((w) => (isProjectFiltered ? true : w.work_status === 'pending' || w.work_status === 'in_progress'))
      .slice(0, 15)
      .map((w) => ({
        id: w.gmail_message_id,
        sender: w.sender_name || w.sender_email || 'Unknown',
        subject: w.subject || '(No Subject)',
        project: w.project_label || 'Unmapped',
        date: w.updated_at,
        type: 'Incoming',
        status: w.work_status === 'completed' ? 'Completed' : w.work_status === 'pending' ? 'Reply Pending' : 'In Progress',
        requiredAction: w.work_status === 'completed' ? 'Done' : w.work_status === 'pending' ? 'Send Reply' : 'Follow Up',
      }));

    const gmailConnected = Boolean(fallbackTokenCookie || userEmail);

    // 9. Today's PM Action Center (deduplicated, urgency-sorted)
    const actionMap = new Map();
    const addAction = (key, item) => {
      if (!actionMap.has(key)) actionMap.set(key, item);
    };

    for (const t of deadlineTaskList.filter((x) => x.bucket === 'Overdue').slice(0, 5)) {
      addAction(`overdue-task-${t.id}`, {
        id: `overdue-task-${t.id}`,
        title: `Review overdue task: ${t.title}`,
        project: t.projectName,
        responsible: t.assignedTo,
        priority: 'High',
        dueDate: t.dueDate,
        status: t.status,
        href: '/tasks',
      });
    }

    for (const p of activeProjects.filter((x) => x.health === 'Critical' || x.health === 'At Risk').slice(0, 4)) {
      addAction(`risk-proj-${p.id}`, {
        id: `risk-proj-${p.id}`,
        title: `Review ${p.health.toLowerCase()} project: ${p.name}`,
        project: p.name,
        responsible: p.assignee,
        priority: p.health === 'Critical' ? 'High' : 'Medium',
        dueDate: p.dueDate,
        status: p.health,
        href: '/projects',
      });
    }

    for (const a of pendingApprovalList.slice(0, 4)) {
      addAction(`approval-${a.id}`, {
        id: `approval-${a.id}`,
        title: `Follow up on ${a.category}: ${a.pendingItem}`,
        project: a.projectName,
        responsible: a.clientName,
        priority: a.daysPending >= 5 ? 'High' : 'Medium',
        dueDate: a.pendingSince,
        status: `${a.daysPending}d pending`,
        href: a.href,
      });
    }

    for (const b of blockerItems.slice(0, 3)) {
      addAction(`blocker-${b.id}`, {
        id: `blocker-${b.id}`,
        title: `Resolve blocker: ${b.title}`,
        project: b.projectName,
        responsible: b.responsiblePerson,
        priority: b.severity === 'Critical' || b.severity === 'High' ? 'High' : 'Medium',
        dueDate: null,
        status: `${b.daysPending}d open`,
        href: '/projects',
      });
    }

    const priorityRank = { High: 0, Medium: 1, Low: 2 };
    const pmActionCenter = Array.from(actionMap.values())
      .sort((a, b) => (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2))
      .slice(0, 12);

    const longWaitingApprovals = pendingApprovalList.filter((a) => a.daysPending >= 3).length;
    const dailyDigest = `Today you have ${overdueTasks} overdue task${overdueTasks === 1 ? '' : 's'}, ${longWaitingApprovals} client approval${longWaitingApprovals === 1 ? '' : 's'} waiting 3+ days, and ${atRiskProjects} at-risk or critical project${atRiskProjects === 1 ? '' : 's'}.`;

    // 10. Previous-Day & Email Reminders (fetched from email_work_items + pending approvals/tasks)
    const reminders = [];
    for (const w of filteredWorkItems) {
      if (w.work_status !== 'pending' && w.work_status !== 'in_progress') continue;
      const ageDays = daysBetween(w.updated_at, now);
      const text = `${w.subject || ''} ${w.snippet || ''}`.toLowerCase();
      const isApproval =
        text.includes('approv') ||
        text.includes('feedback') ||
        text.includes('access') ||
        text.includes('review');
      reminders.push({
        id: `rem-mail-${w.gmail_message_id}`,
        type: isApproval ? 'Pending Approval' : 'Client Email',
        title: w.subject || '(No Subject)',
        from: w.sender_name || w.sender_email || 'Client',
        project: w.project_label || 'Inbox',
        ageLabel: ageDays === 0 ? 'Today' : ageDays === 1 ? 'Yesterday' : `${ageDays}d ago`,
        ageDays,
        href: `/emails?open=${encodeURIComponent(w.gmail_message_id)}`,
      });
    }
    for (const t of deadlineTaskList) {
      if (t.bucket === 'Overdue') {
        reminders.push({
          id: `rem-task-${t.id}`,
          type: 'Previous-Day Work',
          title: t.title,
          from: t.assignedTo,
          project: t.projectName,
          ageLabel: t.dueDate ? `Due ${t.dueDate.toString().slice(0, 10)}` : 'Overdue',
          ageDays: daysBetween(t.dueDate, now),
          href: '/tasks',
        });
      }
    }
    reminders.sort((a, b) => b.ageDays - a.ageDays);

    return {
      connected: true,
      gmailConnected,
      error: null,
      dailyDigest,
      reminders: reminders.slice(0, 8),
      kpis: {
        totalActiveProjects,
        overdueTasks,
        pendingClientApprovals: pendingApprovalList.length,
        atRiskProjects,
        completedProjects,
        upcomingDeadlines,
      },
      chartData: {
        projectHealth: {
          labels: Object.keys(healthCounts),
          counts: Object.values(healthCounts),
        },
        deadlineTasks: {
          labels: ['Overdue', 'Due Today', 'Due Tomorrow', 'Due Within 7 Days', 'Upcoming'],
          counts: [overdueTasks, dueToday, dueTomorrow, dueWithin7, upcomingTasks],
        },
        pendingApprovals: {
          labels: APPROVAL_CATEGORIES,
          counts: APPROVAL_CATEGORIES.map((c) => approvalCounts[c]),
        },
        teamWorkload: {
          labels: workloadEntries.map(([name]) => name),
          completed: workloadEntries.map(([, v]) => v.completed),
          inProgress: workloadEntries.map(([, v]) => v.inProgress),
          pending: workloadEntries.map(([, v]) => v.pending),
          overdue: workloadEntries.map(([, v]) => v.overdue),
          totals: workloadEntries.map(([, v]) => v.total),
        },
      },
      deadlineTaskList: deadlineTaskList.slice(0, 15),
      pendingApprovalList: pendingApprovalList.slice(0, 15),
      milestoneTracking: milestoneTracking.slice(0, 10),
      blockerAnalysis: {
        categories: BLOCKER_CATEGORIES.map((c) => ({ category: c, count: blockerCounts[c] })),
        items: blockerItems.slice(0, 12),
      },
      clientCommunication,
      pmActionCenter,
      recentEmails,
      activeProjects: activeProjects.slice(0, 20),
      filterOptions,
    };
  } catch (error) {
    return {
      ...base,
      error: error instanceof Error ? error.message : 'Failed to load dashboard data',
    };
  }
}
