import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const token = request.cookies.get('token')?.value;
  const { pathname } = request.nextUrl;

  const publicPaths = ['/login', '/register', '/forgot-password'];
  // Browsing doctors and the symptom search are open to visitors: the API
  // behind them is public too, and the README advertises them that way.
  const alwaysPublicPaths = ['/', '/about', '/doctors', '/smart-search'];
  const isPublic = publicPaths.some(path => pathname.startsWith(path));
  const isAlwaysPublic = alwaysPublicPaths.some(path => pathname === path || pathname.startsWith(path + '/'));
  const isStaticAsset = pathname.startsWith('/_next') || pathname.startsWith('/images') || pathname === '/favicon.ico';

  if (isStaticAsset) {
    return NextResponse.next();
  }

  if (!token && !isPublic && !isAlwaysPublic) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // The admin area is only for admin accounts. This is a redirect for the UI;
  // every admin API call is still checked on the server.
  if (pathname.startsWith('/admin') && request.cookies.get('role')?.value !== 'admin') {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  if (token && (pathname === '/login' || pathname === '/register' || pathname === '/forgot-password')) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|images|favicon.ico).*)'],
};
