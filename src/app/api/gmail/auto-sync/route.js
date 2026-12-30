import { NextResponse } from 'next/server';
import { getDbConfig, query } from '@/lib/db';
import { classifyEmailsWithGemini, getGeminiConfig } from '@/lib/gemini';
import { gmailFetch, mapWithConcurrency } from '@/lib/gmail-api';
import { getGmailConnectionCredentials } from '@/lib/gmail-auth';
import { findImapRepliedThreadIds } from '@/lib/gmail-imap';
import { findNylasRepliedThreadIds } from '@/lib/nylas';
import {
  getCookieOptions,
  getSessionFromRequest,
  GMAIL_FALLBACK_COOKIE_NAME,
} from '@/lib/session';
import { autoCompleteTasksForMessage } from '@/lib/task-automation';
import { listWorkItems, upsertWorkItem } from '@/lib/work-items';

export const dynamic = 'force-dynamic';

function parseFromHeader(fromHeader = '') {
  const trimmed = String(fromHeader || '').trim();
  const match = trimmed.match(/^"?([^"<]+)"?\s*<([^>]+)>$/);
  if (match) {
    return { name: match[1].trim(), email: match[2].trim() };
  }
  const clean = trimmed.replace(/^<|>$/g, '');
  return { name: clean || 'Unknown', email: clean };
}

export async function POST(request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!getDbConfig().configured) {
    return NextResponse.json({ items: [], autoAddedCount: 0, autoCompletedCount: 0 });
  }

  const userEmail = session.gmailAddress || session.email;
  const fallbackCookie = request.cookies.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  try {
    const body = await request.json().catch(() => ({}));
    const incomingMessages = Array.isArray(body?.messages) ? body.messages : [];

    const existingItems = await listWorkItems(userEmail);
    const existingById = new Map(existingItems.map((it) => [it.gmail_message_id, it]));

    let creds = null;
    let accessToken = null;
    let updatedFallbackCookie = null;
    try {
      creds = await getGmailConnectionCredentials(session, fallbackCookie);
      accessToken = creds.accessToken;
      updatedFallbackCookie = creds.updatedFallbackCookie;
    } catch {
      return NextResponse.json({
        items: existingItems,
        autoAddedCount: 0,
        autoCompletedCount: 0,
      });
    }

    let autoCompletedCount = 0;
    let autoAddedCount = 0;

    // 1. Auto-Complete: check if any Pending/In-Progress thread now has a SENT reply as the latest message
    const pendingItems = existingItems.filter(
      (it) => (it.work_status === 'pending' || it.work_status === 'in_progress') && it.gmail_thread_id
    );

    if (pendingItems.length > 0 && creds.mode === 'nylas') {
      try {
        const repliedThreads = await findNylasRepliedThreadIds({
          grantId: creds.grantId,
          threadIds: pendingItems.map((it) => it.gmail_thread_id),
        });
        for (const item of pendingItems) {
          if (repliedThreads.has(item.gmail_thread_id)) {
            await upsertWorkItem({
              userEmail,
              gmailMessageId: item.gmail_message_id,
              gmailThreadId: item.gmail_thread_id,
              workStatus: 'completed',
            });
            await autoCompleteTasksForMessage({
              userId: session.userId || null,
              gmailMessageId: item.gmail_message_id,
            });
            autoCompletedCount += 1;
          }
        }
      } catch {
        // Non-fatal Nylas sent check failure
      }
    } else if (pendingItems.length > 0 && creds.mode === 'imap') {
      try {
        const repliedThreads = await findImapRepliedThreadIds({
          gmailAddress: creds.gmailAddress,
          appPassword: creds.appPassword,
          threadIds: pendingItems.map((it) => it.gmail_thread_id),
        });
        for (const item of pendingItems) {
          if (repliedThreads.has(item.gmail_thread_id)) {
            await upsertWorkItem({
              userEmail,
              gmailMessageId: item.gmail_message_id,
              gmailThreadId: item.gmail_thread_id,
              workStatus: 'completed',
            });
            await autoCompleteTasksForMessage({
              userId: session.userId || null,
              gmailMessageId: item.gmail_message_id,
            });
            autoCompletedCount += 1;
          }
        }
      } catch {
        // Non-fatal IMAP sent check failure
      }
    } else if (pendingItems.length > 0 && accessToken) {
      try {
        const sentList = await gmailFetch(accessToken, '/messages?labelIds=SENT&maxResults=40');
        const sentThreadIds = new Set(
          (sentList.messages || []).map((m) => m.threadId).filter(Boolean)
        );

        const candidates = pendingItems.filter((it) => sentThreadIds.has(it.gmail_thread_id));
        await mapWithConcurrency(candidates, 5, async (item) => {
          try {
            const thread = await gmailFetch(
              accessToken,
              `/threads/${encodeURIComponent(item.gmail_thread_id)}?format=minimal`
            );
            const threadMsgs = Array.isArray(thread.messages) ? thread.messages : [];
            const lastMsg = threadMsgs[threadMsgs.length - 1];
            const lastLabels = Array.isArray(lastMsg?.labelIds) ? lastMsg.labelIds : [];
            if (lastLabels.includes('SENT')) {
              await upsertWorkItem({
                userEmail,
                gmailMessageId: item.gmail_message_id,
                gmailThreadId: item.gmail_thread_id,
                workStatus: 'completed',
              });
              await autoCompleteTasksForMessage({
                userId: session.userId || null,
                gmailMessageId: item.gmail_message_id,
              });
              autoCompletedCount += 1;
            }
          } catch {
            // Skip thread on transient error
          }
        });
      } catch {
        // Non-fatal sent check failure
      }
    }

    // Build clientEmail -> projectName lookup for auto-linking incoming emails
    const clientEmailToProject = new Map();
    try {
      const projClientRows = await query(
        `SELECT p.name AS project_name, c.email, c.secondary_emails
         FROM projects p
         JOIN clients c ON c.id = p.client_id
         WHERE p.is_archived = 0`
      );
      for (const row of projClientRows) {
        const primary = String(row.email || '').trim().toLowerCase();
        if (primary) clientEmailToProject.set(primary, row.project_name);
        if (row.secondary_emails) {
          for (const extra of String(row.secondary_emails).split(/[,;\s]+/)) {
            const clean = extra.trim().toLowerCase();
            if (clean && clean.includes('@')) {
              clientEmailToProject.set(clean, row.project_name);
            }
          }
        }
      }
    } catch {
      // Non-fatal
    }

    // 2. Auto-Pending & Auto-Project Link: classify untracked Inbox messages with Gemini AI
    const untracked = incomingMessages
      .filter((m) => m?.id && !existingById.has(m.id))
      .filter((m) => {
        const labels = Array.isArray(m.labelIds) ? m.labelIds : [];
        return !labels.includes('SENT') || labels.includes('INBOX');
      })
      .slice(0, 25);

    if (untracked.length > 0 && getGeminiConfig().configured) {
      try {
        const classifications = await classifyEmailsWithGemini({ messages: untracked });

        for (const msg of untracked) {
          const info = classifications[msg.id];
          if (!info) continue;

          const parsedFrom = parseFromHeader(msg.from || '');
          const matchedProject =
            clientEmailToProject.get(String(parsedFrom.email || '').toLowerCase()) || null;

          const shouldBePending =
            Boolean(info.needsReply) ||
            Boolean(matchedProject) ||
            info.category === 'Urgent / Action Needed' ||
            info.category === 'Approval Request';

          await upsertWorkItem({
            userEmail,
            gmailMessageId: msg.id,
            gmailThreadId: msg.threadId || null,
            senderName: parsedFrom.name,
            senderEmail: parsedFrom.email,
            subject: msg.subject || '(No Subject)',
            snippet: msg.snippet || '',
            workStatus: shouldBePending ? 'pending' : 'ignored',
            projectLabel: matchedProject,
            note: shouldBePending ? info.summary || null : null,
          });

          if (shouldBePending) {
            autoAddedCount += 1;
          }
        }
      } catch (err) {
        console.error('Auto-sync Gemini triage error:', err.message);
      }
    }

    // Also auto-link any already-tracked items missing a project_label when sender matches a client
    if (clientEmailToProject.size > 0) {
      for (const item of existingItems) {
        if (item.project_label) continue;
        const matched = clientEmailToProject.get(String(item.sender_email || '').toLowerCase());
        if (matched) {
          await upsertWorkItem({
            userEmail,
            gmailMessageId: item.gmail_message_id,
            projectLabel: matched,
          });
        }
      }
    }

    const updatedItems = await listWorkItems(userEmail);
    const response = NextResponse.json({
      items: updatedItems,
      autoAddedCount,
      autoCompletedCount,
    });

    if (updatedFallbackCookie) {
      response.cookies.set(GMAIL_FALLBACK_COOKIE_NAME, updatedFallbackCookie, getCookieOptions());
    }

    return response;
  } catch (err) {
    console.error('Auto-sync error:', err);
    return NextResponse.json({ error: err.message || 'Auto-sync failed' }, { status: 400 });
  }
}
