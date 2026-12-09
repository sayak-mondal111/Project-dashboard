const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export const EMAIL_CATEGORIES = [
  'Client Project',
  'Approval Request',
  'Urgent / Action Needed',
  'Meeting / Schedule',
  'Invoice / Billing',
  'Newsletter / Promo',
  'Automated / Notification',
  'General',
];

export function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  return {
    configured: Boolean(apiKey),
    apiKey,
    model,
  };
}

export function stripHtmlToText(html = '') {
  if (!html || typeof html !== 'string') return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function callGeminiJson({ systemPrompt, userPrompt, temperature = 0.2 }) {
  const { configured, apiKey, model } = getGeminiConfig();
  if (!configured) {
    throw new Error('GEMINI_API_KEY is not configured in .env.local.');
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature,
        responseMimeType: 'application/json',
      },
    }),
    cache: 'no-store',
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload.error?.message || `Gemini API error (${res.status})`);
  }

  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  try {
    return JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  }
}

/**
 * Classifies and optionally filters a batch of Gmail messages using Gemini.
 */
export async function classifyEmailsWithGemini({ messages = [], customPrompt = '' }) {
  const batch = messages.slice(0, 40).map((m) => ({
    id: m.id,
    from: String(m.from || '').slice(0, 140),
    subject: String(m.subject || '').slice(0, 200),
    snippet: String(m.snippet || '').slice(0, 260),
    unread: Boolean(m.unread),
  }));

  if (batch.length === 0) {
    return {};
  }

  const systemPrompt = `You are an AI email triage assistant for a project management dashboard (ProjectHub).
Classify each email accurately using ONLY these categories:
${EMAIL_CATEGORIES.map((c) => `- "${c}"`).join('\n')}

Return JSON with this exact shape:
{
  "results": [
    {
      "id": "<exact input id>",
      "category": "<one of the allowed categories>",
      "priority": "Urgent" | "High" | "Medium" | "Low",
      "needsReply": true | false,
      "summary": "<short 4-9 word actionable summary>",
      "matched": true | false
    }
  ]
}

Rules:
- Set "needsReply": true only when a human sender expects a response (never for newsletters, marketing promos, or no-reply notifications).
- If "customFilterPrompt" is provided, set "matched": true ONLY for emails matching that filter intent; if empty, set "matched": true for all emails.`;

  const userPrompt = JSON.stringify({
    customFilterPrompt: customPrompt.trim(),
    emails: batch,
  });

  const parsed = await callGeminiJson({ systemPrompt, userPrompt, temperature: 0.1 });
  const list = Array.isArray(parsed?.results) ? parsed.results : [];

  const map = {};
  for (const item of list) {
    if (!item?.id) continue;
    map[item.id] = {
      category: EMAIL_CATEGORIES.includes(item.category) ? item.category : 'General',
      priority: ['Urgent', 'High', 'Medium', 'Low'].includes(item.priority) ? item.priority : 'Medium',
      needsReply: Boolean(item.needsReply),
      summary: String(item.summary || '').slice(0, 120),
      matched: customPrompt.trim() ? Boolean(item.matched) : true,
    };
  }
  return map;
}

/**
 * Drafts a context-aware email reply using Gemini.
 */
export async function draftEmailReplyWithGemini({
  email,
  tone = 'Professional',
  instructions = '',
  senderName = 'Sayak',
}) {
  const rawBody = email.bodyText || stripHtmlToText(email.bodyHtml || '') || email.snippet || '';
  const trimmedBody = rawBody.slice(0, 6000);

  const fromLower = String(email.from || '').toLowerCase();
  const isNoReply =
    fromLower.includes('no-reply') ||
    fromLower.includes('noreply') ||
    fromLower.includes('donotreply') ||
    fromLower.includes('mailer-daemon');

  const systemPrompt = `You are an AI email reply assistant helping ${senderName} reply to emails in ProjectHub.
Write clear, natural, helpful email replies without placeholders like "[Your Name]" unless truly unknown (sign off using "${senderName}").
Match the language of the incoming email or user instructions (if instructions are in Bengali/Banglish or ask for Bengali, write cleanly; otherwise match the email's language).

Return JSON with this exact shape:
{
  "subject": "<reply subject, usually starting with Re: if not already>",
  "replyText": "<complete ready-to-send plain text reply body>"
}`;

  const userPrompt = JSON.stringify({
    tone,
    userInstructions: instructions.trim() || 'Write a polite, clear, helpful reply addressing the email.',
    incomingEmail: {
      from: email.from || '',
      to: email.to || '',
      subject: email.subject || '(No Subject)',
      body: trimmedBody,
    },
  });

  const parsed = await callGeminiJson({ systemPrompt, userPrompt, temperature: 0.35 });

  const baseSubject = String(email.subject || '(No Subject)');
  const defaultSubject = /^re:/i.test(baseSubject) ? baseSubject : `Re: ${baseSubject}`;

  return {
    subject: String(parsed?.subject || defaultSubject),
    replyText: String(parsed?.replyText || '').trim(),
    isNoReplySender: isNoReply,
  };
}

/**
 * Extracts a structured actionable task from an email using Gemini.
 */
export async function extractTaskFromEmailWithGemini({ email, projectNames = [] }) {
  const rawBody = email.bodyText || stripHtmlToText(email.bodyHtml || '') || email.snippet || '';
  const trimmedBody = rawBody.slice(0, 5000);

  const systemPrompt = `You are a project coordinator assistant extracting actionable tasks from emails.
Return JSON with this exact shape:
{
  "title": "<concise 4-10 word task title>",
  "description": "<1-3 sentence clear task instructions>",
  "assignedTo": "<person name if mentioned, otherwise empty string>",
  "priority": "Low" | "Medium" | "High" | "Urgent",
  "dueDate": "<YYYY-MM-DD if a specific date is mentioned, otherwise empty string>",
  "suggestedProjectName": "<best matching project from availableProjects if obvious, otherwise empty string>"
}`;

  const userPrompt = JSON.stringify({
    availableProjects: projectNames,
    email: {
      from: email.from || '',
      subject: email.subject || '(No Subject)',
      body: trimmedBody,
    },
  });

  const parsed = await callGeminiJson({ systemPrompt, userPrompt, temperature: 0.15 });
  return {
    title: String(parsed?.title || email.subject || 'Follow up on email').slice(0, 200),
    description: String(parsed?.description || email.snippet || '').trim(),
    assignedTo: String(parsed?.assignedTo || '').slice(0, 120),
    priority: ['Low', 'Medium', 'High', 'Urgent'].includes(parsed?.priority)
      ? parsed.priority
      : 'Medium',
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(parsed?.dueDate || '')) ? parsed.dueDate : '',
    suggestedProjectName: String(parsed?.suggestedProjectName || ''),
  };
}
