import { NextResponse } from 'next/server';
import {
  GMAIL_FALLBACK_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE_NAME);
  response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  response.cookies.delete(GMAIL_FALLBACK_COOKIE_NAME);
  return response;
}
