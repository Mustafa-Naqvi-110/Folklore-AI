import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password, next } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    // Create a fresh Supabase client for this request.
    const supabase = createClient(supabaseUrl, supabaseAnonKey);

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }

    const session = data.session;
    if (!session?.access_token) {
      return NextResponse.json(
        { error: "Authentication succeeded but no session was returned. Please try again." },
        { status: 500 }
      );
    }

    const redirectTo = next || "/studio";

    // Build the response with proper Set-Cookie headers.
    const response = NextResponse.json({ redirectTo });

    const isSecure = process.env.NODE_ENV === "production";
    const maxAgeAccess = 60 * 60 * 24; // 1 day
    const maxAgeRefresh = 60 * 60 * 24 * 7; // 7 days

    response.cookies.set("folklore_access_token_v2", session.access_token, {
      path: "/",
      maxAge: maxAgeAccess,
      sameSite: "lax",
      secure: isSecure,
      httpOnly: true,
    });

    if (session.refresh_token) {
      response.cookies.set("folklore_refresh_token_v2", session.refresh_token, {
        path: "/",
        maxAge: maxAgeRefresh,
        sameSite: "lax",
        secure: isSecure,
        httpOnly: true,
      });
    }

    return response;
  } catch (err) {
    console.error("[/api/auth/login] Unexpected error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred. Please try again." },
      { status: 500 }
    );
  }
}
