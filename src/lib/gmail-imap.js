import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';

const GMAIL_IMAP_HOST = 'imap.gmail.com';
const GMAIL_IMAP_PORT = 993;
const GMAIL_SMTP_HOST = 'smtp.gmail.com';
const GMAIL_SMTP_PORT = 465;

const SYSTEM_MAILBOX_NAMES = new Set([
  'inbox',
  'sent',
  'sent mail',
  'drafts',
  'trash',
  'bin',
  'spam',
  'junk',
  'starred',
  'important',
  'all mail',
  '[gmail]',
]);

export function normalizeAppPassword(raw = '') {
  return String(raw || '').replace(/\s+/g, '').trim();
}

export function isImapMessageId(id = '') {
  return String(id || '').startsWith('imap:');
}

export function isImapThreadId(id = '') {
  return String(id || '').startsWith('imapt:');
}

export function encodeImapMessageId(mailbox, uid) {
  const mb = Buffer.from(String(mailbox || 'INBOX'), 'utf8').toString('base64url');
  return `imap:${mb}:${uid}`;
}

export function decodeImapMessageId(messageId = '') {
  const parts = String(messageId || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'imap') {
    throw new Error('Invalid IMAP message identifier.');
  }
  const mailbox = Buffer.from(parts[1], 'base64url').toString('utf8') || 'INBOX';
  const uid = Number(parts[2]);
  if (!Number.isFinite(uid) || uid <= 0) {
    throw new Error('Invalid IMAP message UID.');
  }
  return { mailbox, uid };
}

function encodeImapThreadId(thrid, fallbackMessageId = '') {
  if (thrid) {
    return `imapt:${String(thrid)}`;
  }
  if (fallbackMessageId) {
    const clean = Buffer.from(String(fallbackMessageId), 'utf8').toString('base64url').slice(0, 64);
    return `imapt:m_${clean}`;
  }
  return null;
}

function formatAddressList(addressObj) {
  if (!addressObj) return '';
  if (typeof addressObj === 'string') return addressObj;
  if (addressObj.text) return addressObj.text;
  const list = Array.isArray(addressObj) ? addressObj : [addressObj];
  return list
    .map((entry) => {
      if (!entry) return '';
      const name = String(entry.name || '').trim();
      const addr = String(entry.address || '').trim();
      if (name && addr) return `${name} <${addr}>`;
      return addr || name;
    })
    .filter(Boolean)
    .join(', ');
}

function mapImapError(err) {
  const raw = String(err?.responseText || err?.message || 'IMAP connection failed');
  if (/AUTHENTICATIONFAILED|Invalid credentials|Username and Password not accepted|Application-specific password/i.test(raw)) {
    return new Error(
      'Invalid Gmail address or App Password. Make sure 2-Step Verification is ON and use a 16-character Google App Password (not your normal Gmail password).'
    );
  }
  if (/IMAP access is disabled|not enabled/i.test(raw)) {
    return new Error('IMAP is disabled in your Gmail settings. Enable IMAP in Gmail → Settings → Forwarding and POP/IMAP.');
  }
  return new Error(raw);
}

async function createImapClient({ gmailAddress, appPassword }) {
  const client = new ImapFlow({
    host: GMAIL_IMAP_HOST,
    port: GMAIL_IMAP_PORT,
    secure: true,
    auth: {
      user: String(gmailAddress || '').trim().toLowerCase(),
      pass: normalizeAppPassword(appPassword),
    },
    logger: false,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 25000,
  });

  try {
    await client.connect();
    return client;
  } catch (err) {
    try {
      await client.logout();
    } catch {
      // Ignore cleanup error
    }
    throw mapImapError(err);
  }
}

async function resolveMailboxName(client, folder = 'inbox') {
  const normalized = String(folder || 'inbox').toLowerCase();
  if (normalized === 'inbox' || normalized === 'unread' || normalized === 'seen') {
    return 'INBOX';
  }

  const list = await client.list();
  if (normalized === 'sent') {
    const sent = list.find((m) => m.specialUse === '\\Sent');
    if (sent) return sent.path;
    const byName = list.find((m) => /sent/i.test(m.path));
    return byName ? byName.path : '[Gmail]/Sent Mail';
  }

  if (normalized === 'trash') {
    const trash = list.find((m) => m.specialUse === '\\Trash');
    if (trash) return trash.path;
    const byName = list.find((m) => /trash|bin/i.test(m.path));
    return byName ? byName.path : '[Gmail]/Trash';
  }

  if (normalized === 'all') {
    const all = list.find((m) => m.specialUse === '\\All');
    if (all) return all.path;
    const byName = list.find((m) => /all mail/i.test(m.path));
    return byName ? byName.path : 'INBOX';
  }

  return 'INBOX';
}

function buildSnippetFromParsed(text = '', html = '') {
  const plain = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain) return plain.slice(0, 220);
  const stripped = String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.slice(0, 220);
}

function formatParsedEmail({ parsed, messageId, threadId, mailbox, flags, internalDate, includeAttachmentsMeta = true }) {
  let bodyHtml = typeof parsed.html === 'string' ? parsed.html : '';
  const bodyText = typeof parsed.text === 'string' ? parsed.text : '';
  const attachments = [];

  const parsedAttachments = Array.isArray(parsed.attachments) ? parsed.attachments : [];
  parsedAttachments.forEach((att, idx) => {
    const cid = String(att.contentId || '').replace(/^<|>$/g, '').trim();
    const mimeType = String(att.contentType || 'application/octet-stream');
    const isInlineImage = Boolean(cid) && mimeType.toLowerCase().startsWith('image/') && att.content;

    if (isInlineImage && bodyHtml) {
      const dataUrl = `data:${mimeType};base64,${att.content.toString('base64')}`;
      const escapedCid = cid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      bodyHtml = bodyHtml.replace(new RegExp(`cid:${escapedCid}`, 'gi'), dataUrl);
    }

    if (includeAttachmentsMeta && (att.filename || !isInlineImage)) {
      attachments.push({
        attachmentId: `idx:${idx}`,
        filename: att.filename || `attachment-${idx + 1}`,
        mimeType,
        size: Number(att.size || att.content?.length || 0),
        isInline: Boolean(att.related || att.contentDisposition === 'inline'),
      });
    }
  });

  const referencesRaw = parsed.references;
  const referencesHeader = Array.isArray(referencesRaw)
    ? referencesRaw.join(' ')
    : String(referencesRaw || '');

  const isUnread = flags ? !flags.has('\\Seen') : false;
  const labelIds = [];
  if (mailbox === 'INBOX') labelIds.push('INBOX');
  if (/sent/i.test(mailbox)) labelIds.push('SENT');
  if (isUnread) labelIds.push('UNREAD');

  return {
    id: messageId,
    threadId: threadId || encodeImapThreadId(null, parsed.messageId || messageId),
    subject: parsed.subject || '(No Subject)',
    from: formatAddressList(parsed.from),
    to: formatAddressList(parsed.to),
    cc: formatAddressList(parsed.cc),
    replyTo: formatAddressList(parsed.replyTo),
    messageIdHeader: parsed.messageId || '',
    referencesHeader,
    date: parsed.date ? new Date(parsed.date).toUTCString() : '',
    internalDate: parsed.date ? new Date(parsed.date).getTime() : internalDate || null,
    snippet: buildSnippetFromParsed(bodyText, bodyHtml),
    unread: isUnread,
    labelIds,
    bodyHtml,
    bodyText,
    attachments,
  };
}

/**
 * Verifies Gmail IMAP credentials before persisting the App Password.
 */
export async function verifyImapCredentials({ gmailAddress, appPassword }) {
  const cleanEmail = String(gmailAddress || '').trim().toLowerCase();
  const cleanPass = normalizeAppPassword(appPassword);

  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid Gmail address.');
  }
  if (!cleanPass || cleanPass.length < 12) {
    throw new Error('Please enter your 16-character Google App Password.');
  }

  const client = await createImapClient({ gmailAddress: cleanEmail, appPassword: cleanPass });
  try {
    await client.list();
  } finally {
    await client.logout().catch(() => {});
  }
  return { ok: true, gmailAddress: cleanEmail, appPassword: cleanPass };
}

/**
 * Lists messages from Gmail via IMAP matching the existing /api/gmail/messages shape.
 */
export async function listImapMessages({
  gmailAddress,
  appPassword,
  folder = 'inbox',
  q = '',
  maxResults = 25,
  pageToken = '',
  excludePromotions = true,
}) {
  const client = await createImapClient({ gmailAddress, appPassword });
  let lock = null;

  try {
    const mailbox = await resolveMailboxName(client, folder);
    lock = await client.getMailboxLock(mailbox, { readOnly: true });

    const searchCriteria = {};
    if (folder === 'unread') {
      searchCriteria.seen = false;
    } else if (folder === 'seen') {
      searchCriteria.seen = true;
    }

    const trimmedQ = String(q || '').trim();
    if (trimmedQ) {
      // Handle Gmail-style "quoted" OR queries simply
      const cleanedTerms = trimmedQ
        .replace(/\(|\)/g, ' ')
        .replace(/\bOR\b/gi, ' ')
        .replace(/-category:\S+/gi, ' ')
        .replace(/is:unread/gi, ' ')
        .replace(/is:read/gi, ' ')
        .replace(/"([^"]+)"/g, '$1')
        .trim();

      if (cleanedTerms) {
        searchCriteria.or = [
          { subject: cleanedTerms },
          { from: cleanedTerms },
          { to: cleanedTerms },
          { body: cleanedTerms },
        ];
      }
    }

    const allUidsRaw = await client.search(
      Object.keys(searchCriteria).length > 0 ? searchCriteria : { all: true },
      { uid: true }
    );
    const allUids = Array.isArray(allUidsRaw) ? allUidsRaw.sort((a, b) => b - a) : [];
    const totalCount = allUids.length;

    const offset = Math.max(0, Number.parseInt(pageToken || '0', 10) || 0);
    const limit = Math.min(Math.max(Number(maxResults) || 25, 1), 100);
    const pageUids = allUids.slice(offset, offset + limit);

    const messages = [];
    if (pageUids.length > 0) {
      const uidSet = pageUids.join(',');
      for await (const msg of client.fetch(
        uidSet,
        {
          uid: true,
          flags: true,
          envelope: true,
          internalDate: true,
          threadId: true,
          labels: true,
          headers: ['subject', 'from', 'to', 'date', 'message-id', 'list-unsubscribe'],
          bodyStructure: true,
        },
        { uid: true }
      )) {
        const labels = msg.labels ? Array.from(msg.labels) : [];
        if (
          excludePromotions &&
          folder !== 'sent' &&
          !trimmedQ &&
          labels.some((lbl) => /promotions|social|updates/i.test(String(lbl)))
        ) {
          continue;
        }

        const env = msg.envelope || {};
        const isUnread = msg.flags ? !msg.flags.has('\\Seen') : false;
        const labelIds = [];
        if (mailbox === 'INBOX') labelIds.push('INBOX');
        if (/sent/i.test(mailbox)) labelIds.push('SENT');
        if (isUnread) labelIds.push('UNREAD');

        const encodedId = encodeImapMessageId(mailbox, msg.uid);
        const threadId = encodeImapThreadId(msg.threadId, env.messageId || encodedId);
        const dt = env.date ? new Date(env.date) : msg.internalDate ? new Date(msg.internalDate) : null;

        messages.push({
          id: encodedId,
          threadId,
          from: formatAddressList(env.from),
          to: formatAddressList(env.to),
          subject: env.subject || '(No Subject)',
          date: dt ? dt.toUTCString() : '',
          internalDate: dt ? dt.getTime() : null,
          snippet: '',
          unread: isUnread,
          labelIds,
        });
      }
    }

    messages.sort((a, b) => (b.internalDate || 0) - (a.internalDate || 0));

    const nextOffset = offset + pageUids.length;
    return {
      messages,
      nextPageToken: nextOffset < totalCount ? String(nextOffset) : null,
      resultSizeEstimate: totalCount,
    };
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

/**
 * Fetches full message detail (HTML, text, inline images, attachment metadata) via IMAP.
 */
export async function getImapMessageDetail({ gmailAddress, appPassword, messageId }) {
  const { mailbox, uid } = decodeImapMessageId(messageId);
  const client = await createImapClient({ gmailAddress, appPassword });
  let lock = null;

  try {
    lock = await client.getMailboxLock(mailbox, { readOnly: true });
    const msg = await client.fetchOne(
      String(uid),
      {
        uid: true,
        flags: true,
        source: true,
        internalDate: true,
        threadId: true,
      },
      { uid: true }
    );

    if (!msg || !msg.source) {
      throw new Error('Email message not found.');
    }

    const parsed = await simpleParser(msg.source);
    const threadId = encodeImapThreadId(msg.threadId, parsed.messageId || messageId);
    const internalDate = msg.internalDate ? new Date(msg.internalDate).getTime() : null;

    return formatParsedEmail({
      parsed,
      messageId,
      threadId,
      mailbox,
      flags: msg.flags,
      internalDate,
    });
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

/**
 * Downloads a specific attachment buffer from an IMAP message.
 */
export async function getImapAttachment({ gmailAddress, appPassword, messageId, attachmentId }) {
  const { mailbox, uid } = decodeImapMessageId(messageId);
  const idxMatch = String(attachmentId || '').match(/^idx:(\d+)$/);
  if (!idxMatch) {
    throw new Error('Invalid attachment identifier.');
  }
  const targetIdx = Number(idxMatch[1]);

  const client = await createImapClient({ gmailAddress, appPassword });
  let lock = null;

  try {
    lock = await client.getMailboxLock(mailbox, { readOnly: true });
    const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
    if (!msg || !msg.source) {
      throw new Error('Email message not found.');
    }
    const parsed = await simpleParser(msg.source);
    const att = parsed.attachments?.[targetIdx];
    if (!att || !att.content) {
      throw new Error('Attachment not found.');
    }

    return {
      buffer: att.content,
      filename: att.filename || `attachment-${targetIdx + 1}`,
      mimeType: att.contentType || 'application/octet-stream',
    };
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

/**
 * Fetches messages belonging to a Gmail thread via IMAP.
 */
export async function getImapThreadMessages({ gmailAddress, appPassword, threadId }) {
  const rawThread = String(threadId || '');
  const cleanThrid = rawThread.startsWith('imapt:') ? rawThread.slice(6) : rawThread;
  if (!cleanThrid || cleanThrid.startsWith('m_')) {
    return [];
  }

  const client = await createImapClient({ gmailAddress, appPassword });
  let lock = null;

  try {
    const mailbox = await resolveMailboxName(client, 'all');
    lock = await client.getMailboxLock(mailbox, { readOnly: true });

    const uids = await client.search({ threadId: cleanThrid }, { uid: true });
    const list = Array.isArray(uids) ? uids.slice(0, 20) : [];
    const results = [];

    for (const uid of list) {
      const msg = await client.fetchOne(
        String(uid),
        { uid: true, flags: true, source: true, internalDate: true, threadId: true },
        { uid: true }
      );
      if (!msg?.source) continue;
      const parsed = await simpleParser(msg.source);
      results.push(
        formatParsedEmail({
          parsed,
          messageId: encodeImapMessageId(mailbox, msg.uid),
          threadId: rawThread,
          mailbox,
          flags: msg.flags,
          internalDate: msg.internalDate ? new Date(msg.internalDate).getTime() : null,
        })
      );
    }

    results.sort((a, b) => (a.internalDate || 0) - (b.internalDate || 0));
    return results;
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

/**
 * Performs mark_read / mark_unread / trash on a Gmail message via IMAP.
 */
export async function performImapAction({ gmailAddress, appPassword, messageId, action }) {
  const { mailbox, uid } = decodeImapMessageId(messageId);
  const client = await createImapClient({ gmailAddress, appPassword });
  let lock = null;

  try {
    const trashMailbox = action === 'trash' ? await resolveMailboxName(client, 'trash') : null;
    lock = await client.getMailboxLock(mailbox);

    if (action === 'mark_unread') {
      await client.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true });
    } else if (action === 'mark_read') {
      await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
    } else if (action === 'trash') {
      await client.messageMove(String(uid), trashMailbox || '[Gmail]/Trash', { uid: true });
    } else {
      throw new Error(`Unsupported action: ${action}`);
    }
    return { ok: true, action, messageId };
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

/**
 * Lists user-created Gmail labels/folders via IMAP.
 */
export async function listImapLabels({ gmailAddress, appPassword }) {
  const client = await createImapClient({ gmailAddress, appPassword });
  try {
    const boxes = await client.list();
    return boxes
      .filter((b) => {
        const lower = String(b.name || '').toLowerCase();
        const pathLower = String(b.path || '').toLowerCase();
        if (b.specialUse) return false;
        if (pathLower.startsWith('[gmail]')) return false;
        if (SYSTEM_MAILBOX_NAMES.has(lower)) return false;
        return Boolean(b.path);
      })
      .map((b) => ({
        id: b.path,
        name: String(b.name || b.path).trim().slice(0, 120),
      }));
  } finally {
    await client.logout().catch(() => {});
  }
}

/**
 * Searches SEO Monthly & GMB Report emails via IMAP and returns full details.
 */
export async function searchImapSeoReports({ gmailAddress, appPassword, projectQuery = '' }) {
  const client = await createImapClient({ gmailAddress, appPassword });
  let lock = null;

  try {
    const mailbox = await resolveMailboxName(client, 'all');
    lock = await client.getMailboxLock(mailbox, { readOnly: true });

    const criteria = {
      or: [{ subject: 'Monthly SEO' }, { subject: 'GMB Report' }],
    };

    const rawUids = await client.search(criteria, { uid: true });
    const uids = Array.isArray(rawUids) ? rawUids.sort((a, b) => b - a).slice(0, 20) : [];
    const projLower = String(projectQuery || '').trim().toLowerCase();
    const reports = [];

    for (const uid of uids) {
      if (reports.length >= 12) break;
      const msg = await client.fetchOne(
        String(uid),
        { uid: true, flags: true, source: true, internalDate: true, threadId: true },
        { uid: true }
      );
      if (!msg?.source) continue;
      const parsed = await simpleParser(msg.source);
      const subject = parsed.subject || '';
      if (projLower && !subject.toLowerCase().includes(projLower)) continue;

      const detail = formatParsedEmail({
        parsed,
        messageId: encodeImapMessageId(mailbox, msg.uid),
        threadId: encodeImapThreadId(msg.threadId, parsed.messageId),
        mailbox,
        flags: msg.flags,
        internalDate: msg.internalDate ? new Date(msg.internalDate).getTime() : null,
      });

      reports.push({
        id: detail.id,
        subject: detail.subject,
        from: detail.from,
        date: detail.date,
        bodyHtml: detail.bodyHtml,
        bodyText: detail.bodyText,
        attachments: detail.attachments,
      });
    }

    return reports;
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

/**
 * Checks whether any pending thread IDs have a Sent reply via IMAP.
 */
export async function findImapRepliedThreadIds({ gmailAddress, appPassword, threadIds = [] }) {
  const cleanTargets = new Set(
    threadIds
      .filter((t) => typeof t === 'string' && t.startsWith('imapt:') && !t.startsWith('imapt:m_'))
      .map((t) => t.slice(6))
  );
  if (cleanTargets.size === 0) return new Set();

  const client = await createImapClient({ gmailAddress, appPassword });
  let lock = null;
  const replied = new Set();

  try {
    const sentBox = await resolveMailboxName(client, 'sent');
    lock = await client.getMailboxLock(sentBox, { readOnly: true });
    const allSent = await client.search({ all: true }, { uid: true });
    const recentSent = Array.isArray(allSent) ? allSent.sort((a, b) => b - a).slice(0, 60) : [];

    if (recentSent.length > 0) {
      for await (const msg of client.fetch(recentSent.join(','), { threadId: true }, { uid: true })) {
        if (msg.threadId && cleanTargets.has(String(msg.threadId))) {
          replied.add(`imapt:${msg.threadId}`);
        }
      }
    }
    return replied;
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

/**
 * Sends an email (or reply with attachments) through Gmail SMTP using an App Password.
 */
export async function sendSmtpEmail({
  gmailAddress,
  appPassword,
  senderName = '',
  to,
  subject,
  bodyText,
  inReplyTo = '',
  references = '',
  attachments = [],
}) {
  const cleanEmail = String(gmailAddress || '').trim().toLowerCase();
  const cleanPass = normalizeAppPassword(appPassword);

  const transporter = nodemailer.createTransport({
    host: GMAIL_SMTP_HOST,
    port: GMAIL_SMTP_PORT,
    secure: true,
    auth: {
      user: cleanEmail,
      pass: cleanPass,
    },
  });

  const mailOptions = {
    from: senderName ? `"${String(senderName).replace(/"/g, '')}" <${cleanEmail}>` : cleanEmail,
    to: String(to || '').trim(),
    subject: subject || '(No Subject)',
    text: String(bodyText || ''),
  };

  if (inReplyTo) mailOptions.inReplyTo = String(inReplyTo).trim();
  if (references) mailOptions.references = String(references).trim();

  if (Array.isArray(attachments) && attachments.length > 0) {
    mailOptions.attachments = attachments.map((att) => ({
      filename: String(att.name || 'attachment'),
      content: Buffer.from(String(att.base64 || ''), 'base64'),
      contentType: String(att.type || 'application/octet-stream'),
    }));
  }

  try {
    const info = await transporter.sendMail(mailOptions);
    return {
      ok: true,
      id: info.messageId || `smtp_${Date.now()}`,
    };
  } catch (err) {
    throw mapImapError(err);
  }
}
