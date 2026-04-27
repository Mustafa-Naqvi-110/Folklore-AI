const LOCAL_BACKEND_FALLBACK = "http://127.0.0.1:8000";

function normalizeBaseUrl(raw: string) {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      "Invalid backend URL configuration. BACKEND_BASE_URL or NEXT_PUBLIC_BACKEND_BASE_URL must be an absolute URL."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Invalid backend URL protocol. Use http:// or https://.");
  }

  return parsed.toString().replace(/\/$/, "");
}

export function getBackendBaseUrl() {
  const configured = process.env.BACKEND_BASE_URL?.trim() || process.env.NEXT_PUBLIC_BACKEND_BASE_URL?.trim() || "";

  if (configured) {
    return normalizeBaseUrl(configured);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Missing backend URL in production. Set BACKEND_BASE_URL (server) or NEXT_PUBLIC_BACKEND_BASE_URL (client)."
    );
  }

  return LOCAL_BACKEND_FALLBACK;
}

export function buildBackendUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getBackendBaseUrl()}${normalizedPath}`;
}

export async function fetchBackend(path: string, init?: RequestInit) {
  let targetUrl = "";
  try {
    targetUrl = buildBackendUrl(path);
    return await fetch(targetUrl, init);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown network error";
    throw new Error(
      `Backend request failed for ${path}. Target: ${targetUrl || "unknown"}. Check BACKEND_BASE_URL / NEXT_PUBLIC_BACKEND_BASE_URL and backend availability. Cause: ${detail}`
    );
  }
}
