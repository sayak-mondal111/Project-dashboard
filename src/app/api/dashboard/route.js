import { NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/session';
import { fetchDashboardData } from '@/lib/dashboard-data';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const filters = {
    from: searchParams.get('from') || '',
    to: searchParams.get('to') || '',
    status: searchParams.get('status') || 'All',
    q: searchParams.get('q') || '',
    projectId: searchParams.get('projectId') || '',
    clientId: searchParams.get('clientId') || '',
    member: searchParams.get('member') || '',
  };

  const session = await getSessionFromRequest(request);
  const fallbackTokenCookie = request.cookies.get('gmail_oauth_tokens')?.value || null;
  const payload = await fetchDashboardData(filters, { session, fallbackTokenCookie });

  return NextResponse.json(payload);
}
