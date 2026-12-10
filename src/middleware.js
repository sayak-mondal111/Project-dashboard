import { NextResponse } from 'next/server';
import { getSafeRedirectPath, getSessionFromRequest } from '@/lib/session';

function isPublicPath(pathname) {
  if (
    pathname.startsWith('/_next/') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml'
  ) {
    return true;
  }

  if (
    pathname === '/login' ||
    pathname === '/env-check' ||
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/google10d367355ce3eedc.html'
  ) {
    return true;
  }

  if (pathname.startsWith('/api/auth/') || pathname === '/api/health') {
    return true;
  }

  return false;
}

export async function middleware(request) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname.startsWith('/_next/') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml'
  ) {
    return NextResponse.next();
  }

  const session = await getSessionFromRequest(request);

  if (pathname === '/login' && session) {
    const nextPath = getSafeRedirectPath(request.nextUrl.searchParams.get('next'), '/');
    return NextResponse.redirect(new URL(nextPath, request.url));
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!session) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const loginUrl = new URL('/login', request.url);
    const requested = `${pathname}${search || ''}`;
    if (requested && requested !== '/') {
      loginUrl.searchParams.set('next', requested);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
