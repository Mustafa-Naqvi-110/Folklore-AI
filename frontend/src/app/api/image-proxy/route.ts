import { NextRequest, NextResponse } from "next/server";
import { getBackendBaseUrl } from "@/lib/backend";

export const runtime = "nodejs";

const ALLOWED_HOST_SUFFIXES = ["replicate.delivery"];

function isAllowedRemoteUrl(value: string) {
  try {
    const parsed = new URL(value);
    const backendBase = new URL(getBackendBaseUrl());

    const isBackendAsset =
      parsed.hostname === backendBase.hostname &&
      parsed.port === backendBase.port &&
      parsed.pathname.startsWith("/assets/");

    if (isBackendAsset && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
      return true;
    }

    if (parsed.protocol !== "https:") {
      return false;
    }

    return ALLOWED_HOST_SUFFIXES.some(
      (suffix) => parsed.hostname === suffix || parsed.hostname.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url") || "";

  if (!isAllowedRemoteUrl(url)) {
    return NextResponse.json({ error: "Invalid or unsupported image URL." }, { status: 400 });
  }

  const upstream = await fetch(url, {
    method: "GET",
    cache: "no-store",
  });

  if (!upstream.ok) {
    return NextResponse.json(
      { error: `Upstream image fetch failed (${upstream.status}).` },
      { status: 502 }
    );
  }

  const contentType = upstream.headers.get("content-type") || "image/jpeg";
  const bytes = await upstream.arrayBuffer();

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
    },
  });
}
