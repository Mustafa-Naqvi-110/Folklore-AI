import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { z } from "zod";
import { ACCESS_COOKIE, REFRESH_COOKIE, clearAuthCookies, writeAuthCookies } from "@/lib/auth-cookies";
import { fetchBackend, getBackendBaseUrl } from "@/lib/backend";

export const runtime = "nodejs";

const requestSchema = z.object({
  imageUrls: z.array(z.string().url()).min(1, "At least one image URL is required."),
  outputName: z.string().min(1).max(80).optional(),
  title: z.string().min(1).max(120).optional(),
});

type AuthTokenResponse = {
  access_token: string;
  refresh_token: string;
  role: string;
  expires_at: number;
};

type BackendExportResponse = {
  pdf_url?: string;
  detail?: string;
};

function toBackendImagePath(imageUrl: string) {
  let parsed: URL;
  let backendUrl: URL;
  try {
    parsed = new URL(imageUrl);
    backendUrl = new URL(getBackendBaseUrl());
  } catch {
    return null;
  }

  const isBackendAsset =
    parsed.hostname === backendUrl.hostname &&
    parsed.port === backendUrl.port &&
    parsed.pathname.startsWith("/assets/generated/");

  if (!isBackendAsset) {
    return null;
  }

  const filename = path.basename(parsed.pathname);
  if (!filename) {
    return null;
  }

  return `generated/${filename}`;
}

async function callExportPdf(accessToken: string | undefined, body: unknown) {
  const headers: HeadersInit = {
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  return fetchBackend("/export/pdf", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    cache: "no-store",
  });
}

async function refreshAccessToken(refreshToken: string) {
  const response = await fetchBackend("/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
    cache: "no-store",
  });

  const payload = (await response.json()) as AuthTokenResponse | { detail?: string };
  if (!response.ok) {
    const message = "detail" in payload && payload.detail ? payload.detail : "Session expired.";
    throw new Error(message);
  }

  return payload as AuthTokenResponse;
}

export async function POST(request: NextRequest) {
  try {
    const parsed = requestSchema.parse(await request.json());
    const outputName =
      parsed.outputName?.trim() || `folklore_panel_${new Date().toISOString().replace(/[:.]/g, "-")}`;
    const imagePaths = parsed.imageUrls.map(toBackendImagePath).filter((value): value is string => Boolean(value));

    if (imagePaths.length !== parsed.imageUrls.length) {
      return NextResponse.json(
        { error: "PDF export supports generated backend panel images only." },
        { status: 400 }
      );
    }

    const exportRequest = {
      image_paths: imagePaths,
      output_name: outputName,
      metadata: {
        title: parsed.title || "FOLKLORE.AI Panel",
      },
    };

    const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

    let upstream = await callExportPdf(accessToken, exportRequest);
    let refreshPayload: AuthTokenResponse | null = null;

    if ((upstream.status === 401 || upstream.status === 403) && refreshToken) {
      try {
        refreshPayload = await refreshAccessToken(refreshToken);
        upstream = await callExportPdf(refreshPayload.access_token, exportRequest);
      } catch {
        const unauthorized = NextResponse.json({ error: "Session expired. Please login again." }, { status: 401 });
        clearAuthCookies(unauthorized);
        return unauthorized;
      }
    }

    const exportPayload = (await upstream.json()) as BackendExportResponse;
    if (!upstream.ok) {
      return NextResponse.json(
        { error: exportPayload.detail || "PDF export failed." },
        { status: upstream.status || 500 }
      );
    }

    if (!exportPayload.pdf_url) {
      return NextResponse.json({ error: "PDF URL missing from export response." }, { status: 502 });
    }

    const pdfResponse = await fetch(exportPayload.pdf_url, { cache: "no-store" });
    if (!pdfResponse.ok) {
      return NextResponse.json({ error: "Failed to fetch exported PDF." }, { status: 502 });
    }

    const bytes = await pdfResponse.arrayBuffer();
    const response = new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${outputName}.pdf"`,
        "Cache-Control": "no-store",
      },
    });

    if (refreshPayload) {
      writeAuthCookies(response, {
        accessToken: refreshPayload.access_token,
        refreshToken: refreshPayload.refresh_token,
        role: refreshPayload.role,
        expiresAt: refreshPayload.expires_at,
      });
    }

    return response;
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues.map((issue) => issue.message).join(" ")
        : error instanceof Error
          ? error.message
          : "Unexpected export failure.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
