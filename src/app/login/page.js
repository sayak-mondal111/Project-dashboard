import LoginClient from '@/components/LoginClient';
import { getGoogleOAuthConfig } from '@/lib/gmail-auth';
import { getSafeRedirectPath } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const oauthConfig = getGoogleOAuthConfig();

  const nextPath = getSafeRedirectPath(
    typeof params?.next === 'string' ? params.next : '/',
    '/'
  );
  const errorCode = typeof params?.error === 'string' ? params.error : '';
  const errorDetail = typeof params?.detail === 'string' ? params.detail : '';

  return (
    <LoginClient
      appName={process.env.NEXT_PUBLIC_APP_NAME || 'ProjectHub'}
      oauthConfigured={Boolean(oauthConfig.clientId && oauthConfig.clientSecret)}
      missingKeys={oauthConfig.missingKeys}
      nextPath={nextPath}
      errorCode={errorCode}
      errorDetail={errorDetail}
    />
  );
}
