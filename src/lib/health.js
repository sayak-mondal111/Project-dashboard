import { getDatabaseHealth } from './db';

/**
 * Builds the runtime, environment variable, and database health payload
 * shared by both /api/health and the /env-check server page.
 */
export async function getHealthReport() {
  const db = await getDatabaseHealth();

  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME || 'ProjectHub',
    environment: process.env.VERCEL_ENV || process.env.APP_ENV || process.env.NODE_ENV || 'development',
    nodeVersion: process.version,
    isVercel: Boolean(process.env.VERCEL),
    region: process.env.VERCEL_REGION || 'local',
    db,
    envChecks: [
      {
        key: 'DATABASE_URL / DB_HOST',
        purpose: 'Connects Vercel Serverless API routes to cloud PostgreSQL or MySQL',
        present: Boolean(process.env.DATABASE_URL || process.env.DB_HOST),
      },
      {
        key: 'GOOGLE_CLIENT_ID',
        purpose: 'Google OAuth 2.0 client identifier for Gmail integration',
        present: Boolean(process.env.GOOGLE_CLIENT_ID),
      },
      {
        key: 'GOOGLE_CLIENT_SECRET',
        purpose: 'Google OAuth 2.0 client secret for token exchange',
        present: Boolean(process.env.GOOGLE_CLIENT_SECRET),
      },
      {
        key: 'TOKEN_ENCRYPTION_KEY',
        purpose: 'AES-256 key used to encrypt stored Gmail OAuth tokens and session cookies',
        present: Boolean(process.env.TOKEN_ENCRYPTION_KEY),
      },
      {
        key: 'GOOGLE_REDIRECT_URI (optional)',
        purpose: 'Custom OAuth callback URL (auto-detected from origin if omitted)',
        present: Boolean(process.env.GOOGLE_REDIRECT_URI),
      },
      {
        key: 'GEMINI_API_KEY',
        purpose: 'Google Gemini API key for AI Gmail filtering and auto-reply drafting',
        present: Boolean(process.env.GEMINI_API_KEY),
      },
    ],
    apiRoutes: [
      { path: '/api/health', status: 'READY' },
      { path: '/api/dashboard', status: 'READY' },
      { path: '/api/projects', status: 'READY' },
      { path: '/api/clients', status: 'READY' },
      { path: '/api/tasks', status: 'READY' },
      { path: '/api/auth/google', status: 'READY' },
      { path: '/api/auth/google/callback', status: 'READY' },
      { path: '/api/auth/me', status: 'READY' },
      { path: '/api/auth/logout', status: 'READY' },
      { path: '/api/gmail/messages', status: 'READY' },
      { path: '/api/gmail/messages/[id]', status: 'READY' },
      { path: '/api/gmail/messages/[id]/attachments/[attachmentId]', status: 'READY' },
      { path: '/api/gmail/threads/[threadId]', status: 'READY' },
      { path: '/api/gmail/send', status: 'READY' },
      { path: '/api/gmail/actions', status: 'READY' },
      { path: '/api/gmail/notifications', status: 'READY' },
      { path: '/api/gmail/work-items', status: 'READY' },
      { path: '/api/gmail/auto-sync', status: 'READY' },
      { path: '/api/gmail/projects', status: 'READY' },
      { path: '/api/gmail/ai-filter', status: 'READY' },
      { path: '/api/gmail/ai-reply', status: 'READY' },
      { path: '/api/gmail/ai-task', status: 'READY' },
      { path: '/api/gmail/disconnect', status: 'READY' },
    ],
    pages: [
      { path: '/', label: 'Dashboard Overview', status: 'READY' },
      { path: '/login', label: 'Google / Gmail Login', status: 'READY' },
      { path: '/emails', label: 'Gmail Account & Inbox', status: 'READY' },
      { path: '/projects', label: 'Projects & Client Contacts', status: 'READY' },
      { path: '/projects/compare', label: 'Project Comparison', status: 'READY' },
      { path: '/clients', label: 'Clients Directory', status: 'READY' },
      { path: '/tasks', label: 'Tasks & Approvals', status: 'READY' },
      { path: '/reports', label: 'Reports & Export', status: 'READY' },
      { path: '/dashboard', label: 'Dashboard Alias', status: 'READY' },
      { path: '/env-check', label: 'Environment & DB Check', status: 'READY' },
    ],
    allCorePassed: db.connected && db.ready,
  };
}
