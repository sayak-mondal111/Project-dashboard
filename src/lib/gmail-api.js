const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(input = '') {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => NAMED_ENTITIES[name] ?? match);
}

export function decodeBase64UrlToBuffer(base64Url = '') {
  if (!base64Url) return Buffer.alloc(0);
  const normalized = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export function decodeBase64UrlToString(base64Url = '') {
  return decodeBase64UrlToBuffer(base64Url).toString('utf-8');
}

export function extractHeader(headers = [], name = '') {
  const target = name.toLowerCase();
  const found = headers.find((h) => String(h.name || '').toLowerCase() === target);
  return found?.value || '';
}

export async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await fn(items[current], current);
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

/**
 * Recursively extracts text/html, text/plain, and attachment metadata from a Gmail message payload.
 */
export function parseGmailPayload(payload, messageId = '') {
  const htmlParts = [];
  const textParts = [];
  const attachments = [];
  const inlineCidData = new Map();

  function walk(part) {
    if (!part) return;
    const mimeType = String(part.mimeType || '').toLowerCase();
    const filename = part.filename || '';
    const headers = part.headers || [];
    const contentId = extractHeader(headers, 'Content-ID')
      .replace(/^<|>$/g, '')
      .trim();
    const disposition = extractHeader(headers, 'Content-Disposition').toLowerCase();

    if (part.body?.data && mimeType === 'text/html' && !filename) {
      htmlParts.push(decodeBase64UrlToString(part.body.data));
    } else if (part.body?.data && mimeType === 'text/plain' && !filename) {
      textParts.push(decodeBase64UrlToString(part.body.data));
    } else if (filename || part.body?.attachmentId) {
      const isInline = Boolean(contentId) || disposition.startsWith('inline');
      if (isInline && contentId && mimeType.startsWith('image/')) {
        if (part.body?.data) {
          const base64 = part.body.data.replace(/-/g, '+').replace(/_/g, '/');
          inlineCidData.set(contentId, `data:${mimeType};base64,${base64}`);
        } else if (part.body?.attachmentId && messageId) {
          const url = `/api/gmail/messages/${encodeURIComponent(
            messageId
          )}/attachments/${encodeURIComponent(
            part.body.attachmentId
          )}?inline=1&mimeType=${encodeURIComponent(
            part.mimeType || mimeType
          )}&filename=${encodeURIComponent(filename || 'image')}`;
          inlineCidData.set(contentId, url);
        }
      }
      if (filename && part.body?.attachmentId) {
        attachments.push({
          attachmentId: part.body.attachmentId,
          filename,
          mimeType: part.mimeType || 'application/octet-stream',
          size: Number(part.body.size || 0),
          inline: Boolean(contentId && disposition.startsWith('inline')),
        });
      }
    }

    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  }

  walk(payload);

  let bodyHtml = htmlParts.join('\n').trim();
  const bodyText = textParts.join('\n').trim();

  if (bodyHtml && inlineCidData.size > 0) {
    for (const [cid, srcUrl] of inlineCidData.entries()) {
      const escapedCid = cid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      bodyHtml = bodyHtml.replace(new RegExp(`cid:${escapedCid}`, 'gi'), srcUrl);
    }
  }

  return {
    bodyHtml,
    bodyText,
    attachments,
  };
}

export async function gmailFetch(accessToken, path) {
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message || `Gmail API request failed (${res.status})`);
  }
  return json;
}
