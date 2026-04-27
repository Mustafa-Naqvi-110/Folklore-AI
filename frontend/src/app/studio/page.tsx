"use client";

import { useCallback, useRef, useState } from "react";
import { StudioNavbar } from "@/components/studio/StudioNavbar";
import { ControlsPanel } from "@/components/studio/ControlsPanel";
import { CanvasPanel } from "@/components/studio/CanvasPanel";
import { addStoredPanel, derivePanelTitle } from "@/lib/panels-store";

type StylePreset =
  | "superhero_american"
  | "manga_japanese"
  | "franco_belgian"
  | "noir"
  | "cartoon_animated"
  | "watercolor_storybook"
  | "pixel_retro"
  | "mythic_fantasy"
  | "horror_gothic"
  | "sci_fi_neon";

type StoryFrame = {
  id: number;
  imageUrl: string;
  panelDescription?: string;
  dialogue?: string;
  characterAction?: string;
  imageWidth?: number;
  imageHeight?: number;
  generationProvider?: string;
  generationNotice?: string;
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

const STYLE_TO_GENRE: Record<StylePreset, string> = {
  superhero_american: "Cinematic",
  manga_japanese: "Manga",
  franco_belgian: "Vintage",
  noir: "Noir",
  cartoon_animated: "Cartoon",
  watercolor_storybook: "Storybook",
  pixel_retro: "Retro",
  mythic_fantasy: "Fantasy",
  horror_gothic: "Horror",
  sci_fi_neon: "Cyberpunk",
};

export default function StudioPage() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedFrames, setGeneratedFrames] = useState<StoryFrame[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);
  const [stylePreset, setStylePreset] = useState<StylePreset>("manga_japanese");
  const [pendingCompositeMeta, setPendingCompositeMeta] = useState<{
    runId: string;
    title: string;
    genre: string;
    createdAt: string;
  } | null>(null);
  const savedCompositeRunRef = useRef<string | null>(null);

  const handleCompositeReady = useCallback((compositeDataUrl: string) => {
    if (!pendingCompositeMeta) {
      return;
    }
    if (savedCompositeRunRef.current === pendingCompositeMeta.runId) {
      return;
    }

    void addStoredPanel({
      title: `${pendingCompositeMeta.title} • PAGE`,
      genre: pendingCompositeMeta.genre,
      imageUrl: compositeDataUrl,
      createdAt: pendingCompositeMeta.createdAt,
      favorite: false,
    });
    savedCompositeRunRef.current = pendingCompositeMeta.runId;
  }, [pendingCompositeMeta]);

  async function handleGenerate(prompt: string) {
    if (!prompt.trim()) {
      setError("Please enter a story prompt before generating.");
      return;
    }

    setIsGenerating(true);
    setGeneratedFrames([]);
    setError(null);
    setInfoText(null);
    setPendingCompositeMeta(null);

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          storyIdea: prompt.trim(),
          stylePreset,
          imageModel: "flux-1.1-pro",
        }),
      });

      const raw = await response.text();
      let payload: { error?: string; storyFrames?: StoryFrame[]; generationNotice?: string | null } = {};
      if (raw) {
        try {
          payload = JSON.parse(raw) as { error?: string; storyFrames?: StoryFrame[] };
        } catch {
          payload.error = raw;
        }
      }

      if (!response.ok) {
        throw new Error(payload.error || "Generation failed. Please try again.");
      }

      const nextFrames = Array.isArray(payload.storyFrames) ? payload.storyFrames : [];
      const validFrames = nextFrames.filter((frame) => frame.imageUrl);
      setGeneratedFrames(validFrames);
      setInfoText(payload.generationNotice || null);

      const baseTitle = derivePanelTitle(prompt);
      const createdAt = new Date().toISOString();
      const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      savedCompositeRunRef.current = null;
      setPendingCompositeMeta({
        runId,
        title: baseTitle,
        genre: STYLE_TO_GENRE[stylePreset],
        createdAt,
      });

      for (let index = 0; index < validFrames.length; index++) {
        const frame = validFrames[index];
        if (!frame.imageUrl) {
          continue;
        }
        try {
          await addStoredPanel({
            title: `${baseTitle} • P${index + 1}`,
            genre: STYLE_TO_GENRE[stylePreset],
            imageUrl: frame.imageUrl,
            createdAt,
            favorite: false,
          });
        } catch (err) {
          alert("Warning: Your panel generated but failed to save to database! " + (err instanceof Error ? err.message : ""));
        }
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Generation failed. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function downloadBlobFromEndpoint(endpoint: string, filename: string) {
    const response = await fetch(endpoint, { method: "GET", cache: "no-store" });
    if (!response.ok) {
      throw new Error("Download failed.");
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }

  function getImageDownloadEndpoint(imageUrl: string) {
    if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
      return `/api/image-proxy?url=${encodeURIComponent(imageUrl)}`;
    }
    return imageUrl;
  }

  async function handleExportImage() {
    const firstImage = generatedFrames[0]?.imageUrl;
    if (!firstImage) {
      return;
    }

    setError(null);
    try {
      await downloadBlobFromEndpoint(getImageDownloadEndpoint(firstImage), "folklore-panel.png");
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Image export failed.");
    }
  }

  async function handleExportPdf() {
    if (generatedFrames.length === 0) {
      return;
    }

    setError(null);
    try {
      const response = await fetch("/api/export/pdf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          imageUrls: generatedFrames.map((frame) => frame.imageUrl),
          outputName: "folklore-storyboard",
          title: "FOLKLORE.AI Storyboard",
        }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error || "PDF export failed.");
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "folklore-storyboard.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "PDF export failed.");
    }
  }

  return (
    <main className="relative min-h-screen bg-[#0A0A0A] overflow-hidden flex flex-col font-sans">
      
      {/* Background Image Setup (matching auth/landing) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center opacity-60 mix-blend-screen transition-all duration-1000"
        style={{ backgroundImage: "url('/frames/ezgif-frame-001.jpg')" }}
      ></div>
      
      {/* Background dark gradient to blend nicely */}
      <div className="absolute inset-0 z-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/70 to-[#0A0A0A]/40 transition-all duration-1000"></div>

      {/* Dim background when generating to focus on canvas */}
      {isGenerating && (
        <div className="absolute inset-0 z-0 bg-black/40 backdrop-blur-sm transition-all duration-1000"></div>
      )}

      <StudioNavbar />

      <div className="relative z-10 flex-1 flex flex-col lg:flex-row w-full h-full min-h-screen">
         
         <div className="w-full lg:w-[45%] xl:w-[40%] flex-shrink-0">
            <ControlsPanel 
              isGenerating={isGenerating} 
              onGenerate={handleGenerate} 
              stylePreset={stylePreset}
              onStylePresetChange={(nextStyle) => setStylePreset(nextStyle as StylePreset)}
            />
         </div>

         <div className="w-full lg:w-[55%] xl:w-[60%] flex-1 h-[60vh] lg:h-screen sticky top-0">
            <CanvasPanel 
              isGenerating={isGenerating} 
              generatedFrames={generatedFrames}
              stylePreset={stylePreset}
              error={error}
              notice={infoText}
              onExportImage={handleExportImage}
              onExportPdf={handleExportPdf}
              onCompositeReady={handleCompositeReady}
            />
         </div>

      </div>

    </main>
  );
}
