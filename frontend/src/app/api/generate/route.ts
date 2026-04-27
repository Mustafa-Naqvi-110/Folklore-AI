import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ACCESS_COOKIE, clearAuthCookies, REFRESH_COOKIE, writeAuthCookies } from "@/lib/auth-cookies";
import { fetchBackend } from "@/lib/backend";

export const runtime = "nodejs";

const stylePresetSchema = z.enum([
  "superhero_american",
  "manga_japanese",
  "franco_belgian",
  "noir",
  "cartoon_animated",
  "watercolor_storybook",
  "pixel_retro",
  "mythic_fantasy",
  "horror_gothic",
  "sci_fi_neon",
]);
const imageModelSchema = z.enum(["flux-1.1-pro", "sdxl"]);

const requestSchema = z.object({
  storyIdea: z.string().min(12, "Story idea is too short."),
  stylePreset: stylePresetSchema,
  imageModel: imageModelSchema.optional(),
});

type BackendPanel = {
  panel_id?: string;
  visual_description?: string;
  camera?: string;
  speech?: string;
  caption?: string;
  dialogue?: string[];
  image_url?: string;
  width?: number;
  height?: number;
  generation_provider?: string;
  generation_notice?: string;
  layout?: {
    bubble?: {
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    };
    tail?: {
      x?: number;
      y?: number;
    } | null;
  };
};

type BackendStoryboardResponse = {
  panels: BackendPanel[];
};

type AuthTokenResponse = {
  access_token: string;
  refresh_token: string;
  role: string;
  expires_at: number;
};

type FrontendStoryFrame = {
  id: number;
  panelDescription: string;
  characterAction: string;
  dialogue: string;
  visualPrompt: string;
  imageUrl: string;
  imageWidth?: number;
  imageHeight?: number;
  generationProvider?: string;
  generationNotice?: string;
  layout?: BackendPanel["layout"];
};

const backendStyleMap: Record<z.infer<typeof stylePresetSchema>, string> = {
  superhero_american: "mythic",
  manga_japanese: "manga",
  franco_belgian: "cinematic",
  noir: "noir",
  cartoon_animated: "mythic",
  watercolor_storybook: "cinematic",
  pixel_retro: "manga",
  mythic_fantasy: "mythic",
  horror_gothic: "noir",
  sci_fi_neon: "cinematic",
};

function normalizeDialogue(panel: BackendPanel) {
  const clip = (value: string, maxLen: number) => {
    const cleaned = value.trim().replace(/\s+/g, " ");
    if (cleaned.length <= maxLen) {
      return cleaned;
    }
    return `${cleaned.slice(0, maxLen - 1)}...`;
  };

  const sanitize = (value: string) =>
    value
      .replace(/\b(?:establishing|rising action|turning point|resolution|climax|falling action)\b(?:\s+(?:panel|shot|beat|scene|frame))?\s*[:\-]?\s*/gi, "")
      .replace(/^(?:[A-Z\s]+PANEL|[A-Z\s]+SHOT)\s*:\s*/, "")
      .replace(/\b(?:wide\s+)?establishing\s+shot\b\s*[:\-]?\s*/gi, "")
      .replace(/\bpanel\s*\d+\s*[:\-]?\s*/gi, "")
      .replace(/\s+/g, " ")
      .trim();

  const isNeeded = (value: string) => {
    const words = value.split(" ").filter(Boolean).length;
    const hasQuote = /["'“”]/.test(value);
    const hasEmphasis = /[!?]/.test(value);
    return words >= 2 && words <= 8 && (hasQuote || hasEmphasis || words <= 5);
  };

  if (typeof panel.speech === "string" && panel.speech.trim()) {
    const cleaned = sanitize(panel.speech);
    return isNeeded(cleaned) ? clip(cleaned, 30) : "";
  }
  if (Array.isArray(panel.dialogue) && panel.dialogue.length > 0) {
    const cleaned = sanitize(panel.dialogue.filter(Boolean).join(" "));
    return isNeeded(cleaned) ? clip(cleaned, 30) : "";
  }
  if (typeof panel.caption === "string" && panel.caption.trim()) {
    const cleaned = sanitize(panel.caption);
    return isNeeded(cleaned) ? clip(cleaned, 36) : "";
  }
  return "";
}

function sanitizePanelDescription(value: string) {
  return value
    .replace(/\b(?:establishing|rising action|turning point|resolution|climax|falling action)\b(?:\s+(?:panel|shot|beat|scene|frame))?\s*[:\-]?\s*/gi, "")
    .replace(/^(?:[A-Z\s]+PANEL|[A-Z\s]+SHOT)\s*:\s*/, "")
    .replace(/\b(?:wide\s+)?establishing\s+shot\b\s*[:\-]?\s*/gi, "")
    .replace(/\bpanel\s*\d+\s*[:\-]?\s*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function inferPanelCount(storyIdea: string) {
  const cleaned = storyIdea.trim().replace(/\s+/g, " ");
  const sentenceCount = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean).length;
  const wordCount = cleaned.split(" ").filter(Boolean).length;
  const fromSentences = Math.max(3, Math.min(7, sentenceCount || 3));
  const fromLength = wordCount < 40 ? 3 : wordCount < 80 ? 4 : wordCount < 130 ? 5 : wordCount < 180 ? 6 : 7;
  return Math.max(fromSentences, fromLength);
}

function mapBackendPanelsToFrames(panels: BackendPanel[]): FrontendStoryFrame[] {
  return panels.map((panel, index) => {
    const panelDescription = sanitizePanelDescription((panel.visual_description || panel.camera || "").trim());
    const dialogue = normalizeDialogue(panel);
    return {
      id: index + 1,
      panelDescription: panelDescription || `Panel ${index + 1}`,
      characterAction: panelDescription || `Action ${index + 1}`,
      dialogue,
      visualPrompt: panelDescription || "",
      imageUrl: panel.image_url || "",
      imageWidth: panel.width,
      imageHeight: panel.height,
      generationProvider: panel.generation_provider,
      generationNotice: panel.generation_notice,
      layout: panel.layout,
    };
  });
}

async function callStoryboard(accessToken: string | undefined, body: unknown) {
  const headers: HeadersInit = {
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  return fetchBackend("/storyboard", {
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
    const body = await request.json();
    const { storyIdea, stylePreset, imageModel } = requestSchema.parse(body);
    const selectedModel = imageModel ?? "flux-1.1-pro";
    const selectedPanelCount = inferPanelCount(storyIdea);
    const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

    const storyboardRequest = {
      prompt: storyIdea,
      style_profile: backendStyleMap[stylePreset],
      consistency_profile: selectedModel === "sdxl" ? "strict" : "standard",
      max_panels: selectedPanelCount,
      image_model: selectedModel,
    };

    let upstream = await callStoryboard(accessToken, storyboardRequest);
    let refreshPayload: AuthTokenResponse | null = null;

    if ((upstream.status === 401 || upstream.status === 403) && refreshToken) {
      try {
        refreshPayload = await refreshAccessToken(refreshToken);
        upstream = await callStoryboard(refreshPayload.access_token, storyboardRequest);
      } catch {
        const unauthorized = NextResponse.json({ error: "Session expired. Please login again." }, { status: 401 });
        clearAuthCookies(unauthorized);
        return unauthorized;
      }
    }

    const payload = (await upstream.json()) as BackendStoryboardResponse | { detail?: string };
    if (!upstream.ok) {
      const detail = "detail" in payload && payload.detail ? payload.detail : "Storyboard generation failed.";
      return NextResponse.json({ error: detail }, { status: upstream.status });
    }

    const mapped = mapBackendPanelsToFrames((payload as BackendStoryboardResponse).panels || []);
    const generationNotice = mapped.find((frame) => frame.generationNotice)?.generationNotice;
    const response = NextResponse.json({
      storyFrames: mapped,
      usedFallbackScript: false,
      generationNotice: generationNotice || null,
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
          : "Unexpected generation failure.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
