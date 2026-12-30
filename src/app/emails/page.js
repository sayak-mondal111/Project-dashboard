import { cookies } from 'next/headers';
import GmailClient from '@/components/GmailClient';
import { getDbConfig } from '@/lib/db';
import { getGeminiConfig } from '@/lib/gemini';
import { getGmailConnectionSummary, getGoogleOAuthConfig } from '@/lib/gmail-auth';
import { getNylasConfig } from '@/lib/nylas';
import { getServerSession, GMAIL_FALLBACK_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function EmailsPage({ searchParams }) {
  const params = await searchParams;
  const session = await getServerSession();
  const cookieStore = await cookies();
  const fallbackCookie = cookieStore.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  const connection = await getGmailConnectionSummary(session, fallbackCookie);
  const dbConnected = getDbConfig().configured;

  const oauthConfig = getGoogleOAuthConfig();
  const nylasConfig = getNylasConfig();
  const geminiConfig = getGeminiConfig();

  return (
    <GmailClient
      user={session}
      initialConnection={connection}
      dbConnected={dbConnected}
      oauthConfigured={Boolean(oauthConfig.clientId && oauthConfig.clientSecret)}
      nylasConfigured={Boolean(nylasConfig.apiKey && nylasConfig.clientId)}
      geminiConfigured={geminiConfig.configured}
      justConnected={params?.connected === '1'}
      initialTab={typeof params?.tab === 'string' ? params.tab : 'inbox'}
      initialOpenId={typeof params?.open === 'string' ? params.open : ''}
      errorCode={typeof params?.error === 'string' ? params.error : ''}
      errorDetail={typeof params?.detail === 'string' ? params.detail : ''}
    />
  );
}
