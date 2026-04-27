import { NextResponse } from "next/server";

export const ACCESS_COOKIE = "folklore_access_token_v2";
export const REFRESH_COOKIE = "folklore_refresh_token_v2";
export const ROLE_COOKIE = "folklore_user_role_v2";

const isProd = process.env.NODE_ENV === "production";

type AuthCookiePayload = {
  accessToken: string;
  refreshToken: string;
  role: string;
  expiresAt: number;
};

export function writeAuthCookies(response: NextResponse, payload: AuthCookiePayload) {
  const maxAgeSeconds = Math.max(60, payload.expiresAt - Math.floor(Date.now() / 1000));

  response.cookies.set(ACCESS_COOKIE, payload.accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSeconds,
  });

  response.cookies.set(REFRESH_COOKIE, payload.refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });

  response.cookies.set(ROLE_COOKIE, payload.role, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}

export function clearAuthCookies(response: NextResponse) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, ROLE_COOKIE]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      expires: new Date(0),
    });
  }
}
