import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ACCESS_COOKIE } from "@/lib/auth-cookies";

const PROTECTED_PATHS = ["/studio"];

function isProtectedPath(pathname: string) {
  return PROTECTED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function middleware(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  // Supabase automatically formats its cookie keys based on project ID.
  const supabaseCookieKeys = Array.from(request.cookies.getAll().map(c => c.name)).filter(name => name.includes('-auth-token'));
  const hasToken = token || supabaseCookieKeys.length > 0;
  
  const pathname = request.nextUrl.pathname;

  if (isProtectedPath(pathname) && !hasToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname === "/login" && hasToken) {
    return NextResponse.redirect(new URL("/studio", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/studio/:path*", "/login"],
};
