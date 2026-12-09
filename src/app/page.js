import { cookies } from 'next/headers';
import DashboardClient from '@/components/DashboardClient';
import { fetchDashboardData } from '@/lib/dashboard-data';
import { getServerSession, GMAIL_FALLBACK_COOKIE_NAME } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }) {
  const params = await searchParams;
  const filters = {
    from: typeof params?.from === 'string' ? params.from : '',
    to: typeof params?.to === 'string' ? params.to : '',
    status: typeof params?.status === 'string' ? params.status : '',
    q: typeof params?.q === 'string' ? params.q : '',
  };

  const [session, cookieStore] = await Promise.all([getServerSession(), cookies()]);
  const fallbackTokenCookie = cookieStore.get(GMAIL_FALLBACK_COOKIE_NAME)?.value || null;

  const initialData = await fetchDashboardData(filters, {
    session,
    fallbackTokenCookie,
  });

  return <DashboardClient initialData={initialData} initialFilters={filters} user={session} />;
}
