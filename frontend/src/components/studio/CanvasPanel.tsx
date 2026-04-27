"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import html2canvas from "html2canvas";

type BubbleLayout = {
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

type StoryFrame = {
   id: number;
   imageUrl: string;
   panelDescription?: string;
   dialogue?: string;
   characterAction?: string;
   imageWidth?: number;
   imageHeight?: number;
   layout?: BubbleLayout;
};

interface CanvasPanelProps {
  isGenerating: boolean;
   generatedFrames: StoryFrame[];
   stylePreset: string;
  error?: string | null;
   notice?: string | null;
   onExportImage?: () => void;
   onExportPdf?: () => void;
   onCompositeReady?: (compositeDataUrl: string) => void;
}

type LayoutRect = {
   colStart: number;
   colEnd: number;
   rowStart: number;
   rowEnd: number;
};

type LayoutTemplate = {
   name: string;
   panels4: [LayoutRect, LayoutRect, LayoutRect, LayoutRect];
   panels6: [LayoutRect, LayoutRect, LayoutRect, LayoutRect, LayoutRect, LayoutRect];
};

type BubbleTheme = {
   fill: string;
   border: string;
   text: string;
   tail: string;
};

const TEMPLATE_BY_STYLE: Record<string, LayoutTemplate> = {
   manga_japanese: {
      name: "Manga Vertical",
      panels4: [
         { colStart: 1, colEnd: 5, rowStart: 1, rowEnd: 4 },
         { colStart: 5, colEnd: 9, rowStart: 1, rowEnd: 5 },
         { colStart: 1, colEnd: 4, rowStart: 4, rowEnd: 9 },
         { colStart: 4, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 4, rowStart: 1, rowEnd: 4 },
         { colStart: 4, colEnd: 6, rowStart: 1, rowEnd: 4 },
         { colStart: 6, colEnd: 9, rowStart: 1, rowEnd: 5 },
         { colStart: 1, colEnd: 3, rowStart: 4, rowEnd: 9 },
         { colStart: 3, colEnd: 6, rowStart: 4, rowEnd: 9 },
         { colStart: 6, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
   },
   noir: {
      name: "Noir Strips",
      panels4: [
         { colStart: 1, colEnd: 9, rowStart: 1, rowEnd: 3 },
         { colStart: 1, colEnd: 5, rowStart: 3, rowEnd: 6 },
         { colStart: 5, colEnd: 9, rowStart: 3, rowEnd: 6 },
         { colStart: 1, colEnd: 9, rowStart: 6, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 9, rowStart: 1, rowEnd: 3 },
         { colStart: 1, colEnd: 4, rowStart: 3, rowEnd: 5 },
         { colStart: 4, colEnd: 6, rowStart: 3, rowEnd: 5 },
         { colStart: 6, colEnd: 9, rowStart: 3, rowEnd: 5 },
         { colStart: 1, colEnd: 5, rowStart: 5, rowEnd: 9 },
         { colStart: 5, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
   },
   superhero_american: {
      name: "Hero Splash",
      panels4: [
         { colStart: 1, colEnd: 9, rowStart: 1, rowEnd: 5 },
         { colStart: 1, colEnd: 4, rowStart: 5, rowEnd: 9 },
         { colStart: 4, colEnd: 6, rowStart: 5, rowEnd: 9 },
         { colStart: 6, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 3, rowStart: 4, rowEnd: 7 },
         { colStart: 3, colEnd: 5, rowStart: 4, rowEnd: 7 },
         { colStart: 5, colEnd: 7, rowStart: 4, rowEnd: 7 },
         { colStart: 7, colEnd: 9, rowStart: 4, rowEnd: 7 },
         { colStart: 1, colEnd: 9, rowStart: 7, rowEnd: 9 },
      ],
   },
   franco_belgian: {
      name: "Euro Grid",
      panels4: [
         { colStart: 1, colEnd: 5, rowStart: 1, rowEnd: 5 },
         { colStart: 5, colEnd: 9, rowStart: 1, rowEnd: 5 },
         { colStart: 1, colEnd: 5, rowStart: 5, rowEnd: 9 },
         { colStart: 5, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 4, rowStart: 1, rowEnd: 4 },
         { colStart: 4, colEnd: 6, rowStart: 1, rowEnd: 4 },
         { colStart: 6, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 4, rowStart: 4, rowEnd: 9 },
         { colStart: 4, colEnd: 6, rowStart: 4, rowEnd: 9 },
         { colStart: 6, colEnd: 9, rowStart: 4, rowEnd: 9 },
      ],
   },
   sci_fi_neon: {
      name: "Neon Tilt",
      panels4: [
         { colStart: 1, colEnd: 6, rowStart: 1, rowEnd: 4 },
         { colStart: 6, colEnd: 9, rowStart: 1, rowEnd: 6 },
         { colStart: 1, colEnd: 4, rowStart: 4, rowEnd: 9 },
         { colStart: 4, colEnd: 9, rowStart: 6, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 5, rowStart: 1, rowEnd: 3 },
         { colStart: 5, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 4, rowStart: 3, rowEnd: 6 },
         { colStart: 4, colEnd: 7, rowStart: 4, rowEnd: 7 },
         { colStart: 7, colEnd: 9, rowStart: 4, rowEnd: 9 },
         { colStart: 1, colEnd: 7, rowStart: 6, rowEnd: 9 },
      ],
   },
   mythic_fantasy: {
      name: "Mythic Arc",
      panels4: [
         { colStart: 1, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 4, rowStart: 4, rowEnd: 7 },
         { colStart: 4, colEnd: 9, rowStart: 4, rowEnd: 7 },
         { colStart: 1, colEnd: 9, rowStart: 7, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 9, rowStart: 1, rowEnd: 3 },
         { colStart: 1, colEnd: 4, rowStart: 3, rowEnd: 5 },
         { colStart: 4, colEnd: 6, rowStart: 3, rowEnd: 5 },
         { colStart: 6, colEnd: 9, rowStart: 3, rowEnd: 5 },
         { colStart: 1, colEnd: 5, rowStart: 5, rowEnd: 9 },
         { colStart: 5, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
   },
   horror_gothic: {
      name: "Gothic Cuts",
      panels4: [
         { colStart: 1, colEnd: 4, rowStart: 1, rowEnd: 6 },
         { colStart: 4, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 4, colEnd: 9, rowStart: 4, rowEnd: 7 },
         { colStart: 1, colEnd: 9, rowStart: 7, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 3, rowStart: 1, rowEnd: 5 },
         { colStart: 3, colEnd: 6, rowStart: 1, rowEnd: 3 },
         { colStart: 6, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 3, colEnd: 6, rowStart: 3, rowEnd: 6 },
         { colStart: 6, colEnd: 9, rowStart: 4, rowEnd: 7 },
         { colStart: 1, colEnd: 9, rowStart: 7, rowEnd: 9 },
      ],
   },
   watercolor_storybook: {
      name: "Storybook Blocks",
      panels4: [
         { colStart: 1, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 5, rowStart: 4, rowEnd: 9 },
         { colStart: 5, colEnd: 9, rowStart: 4, rowEnd: 7 },
         { colStart: 5, colEnd: 9, rowStart: 7, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 6, rowStart: 1, rowEnd: 4 },
         { colStart: 6, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 4, rowStart: 4, rowEnd: 6 },
         { colStart: 4, colEnd: 7, rowStart: 4, rowEnd: 6 },
         { colStart: 7, colEnd: 9, rowStart: 4, rowEnd: 6 },
         { colStart: 1, colEnd: 9, rowStart: 6, rowEnd: 9 },
      ],
   },
   pixel_retro: {
      name: "Retro Quad",
      panels4: [
         { colStart: 1, colEnd: 5, rowStart: 1, rowEnd: 5 },
         { colStart: 5, colEnd: 9, rowStart: 1, rowEnd: 5 },
         { colStart: 1, colEnd: 5, rowStart: 5, rowEnd: 9 },
         { colStart: 5, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 4, rowStart: 1, rowEnd: 4 },
         { colStart: 4, colEnd: 6, rowStart: 1, rowEnd: 4 },
         { colStart: 6, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 4, rowStart: 4, rowEnd: 9 },
         { colStart: 4, colEnd: 6, rowStart: 4, rowEnd: 9 },
         { colStart: 6, colEnd: 9, rowStart: 4, rowEnd: 9 },
      ],
   },
   cartoon_animated: {
      name: "Animated Beats",
      panels4: [
         { colStart: 1, colEnd: 6, rowStart: 1, rowEnd: 5 },
         { colStart: 6, colEnd: 9, rowStart: 1, rowEnd: 5 },
         { colStart: 1, colEnd: 4, rowStart: 5, rowEnd: 9 },
         { colStart: 4, colEnd: 9, rowStart: 5, rowEnd: 9 },
      ],
      panels6: [
         { colStart: 1, colEnd: 5, rowStart: 1, rowEnd: 4 },
         { colStart: 5, colEnd: 9, rowStart: 1, rowEnd: 4 },
         { colStart: 1, colEnd: 3, rowStart: 4, rowEnd: 7 },
         { colStart: 3, colEnd: 6, rowStart: 4, rowEnd: 7 },
         { colStart: 6, colEnd: 9, rowStart: 4, rowEnd: 7 },
         { colStart: 1, colEnd: 9, rowStart: 7, rowEnd: 9 },
      ],
   },
};

const BUBBLE_THEME_BY_STYLE: Record<string, BubbleTheme> = {
   manga_japanese: {
      fill: "rgba(255,255,255,0.18)",
      border: "rgba(8,8,8,0.58)",
      text: "#111111",
      tail: "rgba(255,255,255,0.26)",
   },
   noir: {
      fill: "rgba(245,245,245,0.14)",
      border: "rgba(12,12,12,0.68)",
      text: "#121212",
      tail: "rgba(245,245,245,0.2)",
   },
   superhero_american: {
      fill: "rgba(255,252,236,0.2)",
      border: "rgba(32,20,14,0.56)",
      text: "#1a120d",
      tail: "rgba(255,252,236,0.28)",
   },
   sci_fi_neon: {
      fill: "rgba(226,248,255,0.18)",
      border: "rgba(9,26,37,0.55)",
      text: "#0f1e2b",
      tail: "rgba(226,248,255,0.28)",
   },
   mythic_fantasy: {
      fill: "rgba(255,246,220,0.2)",
      border: "rgba(48,35,18,0.56)",
      text: "#22170f",
      tail: "rgba(255,246,220,0.28)",
   },
   horror_gothic: {
      fill: "rgba(238,236,236,0.15)",
      border: "rgba(32,10,10,0.62)",
      text: "#180d0d",
      tail: "rgba(238,236,236,0.23)",
   },
   franco_belgian: {
      fill: "rgba(255,249,228,0.18)",
      border: "rgba(44,34,20,0.5)",
      text: "#2a1f12",
      tail: "rgba(255,249,228,0.25)",
   },
   watercolor_storybook: {
      fill: "rgba(249,252,255,0.2)",
      border: "rgba(38,45,60,0.45)",
      text: "#1c2636",
      tail: "rgba(249,252,255,0.28)",
   },
   pixel_retro: {
      fill: "rgba(255,255,255,0.16)",
      border: "rgba(22,22,22,0.62)",
      text: "#131313",
      tail: "rgba(255,255,255,0.24)",
   },
   cartoon_animated: {
      fill: "rgba(255,251,241,0.2)",
      border: "rgba(28,20,8,0.48)",
      text: "#20170b",
      tail: "rgba(255,251,241,0.3)",
   },
};

function bubbleThemeForStyle(stylePreset: string): BubbleTheme {
   const normalizedStyle = BUBBLE_THEME_BY_STYLE[stylePreset] ? stylePreset : "superhero_american";
   return BUBBLE_THEME_BY_STYLE[normalizedStyle] || BUBBLE_THEME_BY_STYLE.superhero_american;
}

function truncateText(value: string, maxLen: number) {
   const cleaned = value.trim().replace(/\s+/g, " ");
   if (cleaned.length <= maxLen) {
      return cleaned;
   }
   return `${cleaned.slice(0, maxLen - 1)}...`;
}

function clampPercent(value: number) {
   return Math.max(0, Math.min(100, value));
}

function bubbleMetrics(frame: StoryFrame) {
   const imageWidth = Math.max(1, frame.imageWidth || 1024);
   const imageHeight = Math.max(1, frame.imageHeight || 1024);
   const bubble = frame.layout?.bubble;
   const tail = frame.layout?.tail;

   const x = bubble?.x ?? imageWidth * 0.08;
   const y = bubble?.y ?? imageHeight * 0.08;
   const width = bubble?.width ?? imageWidth * 0.46;
   const height = bubble?.height ?? imageHeight * 0.2;

   const leftPct = clampPercent((x / imageWidth) * 100);
   const topPct = clampPercent((y / imageHeight) * 100);
   const widthPct = clampPercent((width / imageWidth) * 100);
   const heightPct = clampPercent((height / imageHeight) * 100);

   const bubbleAnchorX = clampPercent(((x + width * 0.5) / imageWidth) * 100);
   const bubbleAnchorY = clampPercent(((y + height) / imageHeight) * 100);
   const tailX = clampPercent((((tail?.x ?? x + width * 0.5) as number) / imageWidth) * 100);
   const tailY = clampPercent((((tail?.y ?? y + height + 16) as number) / imageHeight) * 100);

   return {
      leftPct,
      topPct,
      widthPct,
      heightPct,
      bubbleAnchorX,
      bubbleAnchorY,
      tailX,
      tailY,
   };
}

function ComicCell({ frame, index, rect, stylePreset }: { frame: StoryFrame | undefined; index: number; rect: LayoutRect; stylePreset: string }) {
   const hasFrame = Boolean(frame?.imageUrl);
   const speechText = (frame?.dialogue || "").trim();
   const speechWordCount = speechText.split(/\s+/).filter(Boolean).length;
   const bubbleTheme = bubbleThemeForStyle(stylePreset);
   const hasBannedStageText = /\b(establishing|rising action|turning point|resolution|panel\s*\d+)\b/i.test(speechText);
   const shouldShowBubble = speechWordCount >= 2 && speechWordCount <= 10 && !hasBannedStageText;
   const bubble = frame ? bubbleMetrics(frame) : null;

   return (
      <div
         className="relative flex-1 w-full h-full border-4 border-black overflow-hidden bg-[#0b0b0b]"
         style={{
            gridColumn: `${rect.colStart} / ${rect.colEnd}`,
            gridRow: `${rect.rowStart} / ${rect.rowEnd}`,
         }}
      >
         {hasFrame ? (
            <div className="absolute inset-0 w-full h-full bg-[#0A0A0A] flex items-center justify-center">
               {/* eslint-disable-next-line @next/next/no-img-element */}
               <img src={frame!.imageUrl} alt={`Generated panel ${index + 1}`} className="max-w-full max-h-full object-contain" />
            </div>
         ) : (
            <div className="absolute inset-0 bg-neutral-900" />
         )}

         {bubble && shouldShowBubble ? (
            <>
               <svg className="absolute inset-0 z-20 pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <circle cx={bubble.tailX} cy={bubble.tailY} r="1.1" fill={bubbleTheme.tail} stroke={bubbleTheme.border} strokeWidth="0.35" />
                  <circle cx={(bubble.tailX + bubble.bubbleAnchorX) / 2} cy={(bubble.tailY + bubble.bubbleAnchorY) / 2} r="1.8" fill={bubbleTheme.tail} stroke={bubbleTheme.border} strokeWidth="0.4" />
               </svg>
               <div
                  className="absolute z-30 px-3 py-2.5 text-[11px] md:text-xs font-semibold leading-snug"
                  style={{
                     left: `${bubble.leftPct}%`,
                     top: `${bubble.topPct}%`,
                     width: `${Math.min(56, Math.max(22, bubble.widthPct))}%`,
                     minHeight: `${Math.max(12, bubble.heightPct)}%`,
                     color: bubbleTheme.text,
                  }}
               >
                  <div className="absolute -left-2 top-3 h-7 w-7 rounded-full" style={{ backgroundColor: bubbleTheme.fill, opacity: 0.95 }} />
                  <div className="absolute left-2 -top-3 h-8 w-8 rounded-full" style={{ backgroundColor: bubbleTheme.fill, opacity: 0.95 }} />
                  <div className="absolute right-3 -top-2 h-7 w-7 rounded-full" style={{ backgroundColor: bubbleTheme.fill, opacity: 0.95 }} />
                  <div className="absolute -right-2 top-4 h-6 w-6 rounded-full" style={{ backgroundColor: bubbleTheme.fill, opacity: 0.95 }} />
                  <div className="absolute left-1/2 -bottom-2 h-6 w-10 -translate-x-1/2 rounded-full" style={{ backgroundColor: bubbleTheme.fill, opacity: 0.95 }} />
                  <div
                     className="relative z-10 rounded-[32px] backdrop-blur-md px-4 py-3 shadow-[0_4px_15px_rgba(0,0,0,0.1)] text-center flex items-center justify-center min-h-full"
                     style={{
                        backgroundColor: bubbleTheme.fill,
                        boxShadow: `inset 0 0 0 1px ${bubbleTheme.border}`,
                     }}
                  >
                     <span className="relative z-20 mx-auto drop-shadow-sm">{truncateText(speechText, 30)}</span>
                  </div>
               </div>
            </>
         ) : null}
      </div>
   );
}

export function CanvasPanel({
   isGenerating,
   generatedFrames,
   stylePreset,
   error,
   notice,
   onExportImage,
   onExportPdf,
   onCompositeReady,
}: CanvasPanelProps) {
   const canExport = Boolean(generatedFrames.length > 0 && !isGenerating && !error);
   const [isPreviewOpen, setIsPreviewOpen] = useState(false);
   const [isMounted, setIsMounted] = useState(false);
   const [pageElement, setPageElement] = useState<HTMLDivElement | null>(null);


   useEffect(() => {
      setIsMounted(true);
   }, []);

   useEffect(() => {
      if (!isPreviewOpen) {
         return;
      }

      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
         document.body.style.overflow = previousOverflow;
      };
   }, [isPreviewOpen]);

   useEffect(() => {
      if (!onCompositeReady || !pageElement || isGenerating || !!error || generatedFrames.length === 0) {
         return;
      }

      let cancelled = false;
      const timeoutId = window.setTimeout(async () => {
         try {
            const canvas = await html2canvas(pageElement, {
               backgroundColor: "#efe4cd",
               scale: 2,
               useCORS: true,
               logging: false,
            });
            if (!cancelled) {
               onCompositeReady(canvas.toDataURL("image/png"));
            }
         } catch {
            // Keep generation flow resilient if page capture fails.
         }
      }, 140);

      return () => {
         cancelled = true;
         window.clearTimeout(timeoutId);
      };
   }, [generatedFrames, stylePreset, isGenerating, error, onCompositeReady, pageElement]);

  return (
   <div className="group relative w-full h-full min-h-[500px] lg:min-h-screen flex items-center justify-center overflow-hidden">
        
       {/* Export Options Toolbar */}
       <AnimatePresence>
               {generatedFrames.length > 0 && !isGenerating && !error && (
                  <motion.div
               initial={{ opacity: 0, y: -20 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, y: -20 }}
               transition={{ duration: 0.5, delay: 0.2 }}
               className="absolute top-8 md:top-12 z-40 flex items-center space-x-2 bg-[#121216]/80 backdrop-blur-xl border border-white/10 p-1.5 rounded-2xl shadow-2xl opacity-0 pointer-events-none transition-opacity duration-200 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto"
            >
              <button
                type="button"
                onClick={onExportImage}
                disabled={!canExport}
                className="flex items-center space-x-2 px-4 py-2 hover:bg-white/10 rounded-xl transition-colors text-sm font-medium text-white/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                   <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                   <span>Export Image</span>
              </button>
              <div className="w-px h-6 bg-white/10"></div>
              <button
                type="button"
                onClick={onExportPdf}
                disabled={!canExport}
                className="flex items-center space-x-2 px-4 py-2 hover:bg-white/10 rounded-xl transition-colors text-sm font-medium text-white/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                   <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h2"/><path d="M8 17h2"/><path d="M14 13h2"/><path d="M14 17h2"/></svg>
                   <span>Export PDF</span>
              </button>
            </motion.div>
          )}
       </AnimatePresence>

          {notice && !isGenerating && (
             <div className="absolute top-24 left-1/2 -translate-x-1/2 z-30 max-w-[90%] px-3 py-2 rounded-xl border border-amber-300/35 bg-amber-500/12 text-amber-100 text-xs md:text-sm font-medium text-center backdrop-blur-sm">
                {notice}
             </div>
          )}

       {/* Container for the object */}
       <motion.div
         initial={{ opacity: 0, scale: 0.95 }}
         animate={{ opacity: 1, scale: 1 }}
         transition={{ duration: 0.8, ease: "easeOut" }}
         className="relative z-10 w-[84%] max-w-[320px] aspect-[1/1.414] shadow-[0_20px_40px_rgba(0,0,0,0.5)] rounded-lg overflow-hidden"
       >
          <AnimatePresence mode="wait">
               {generatedFrames.length === 0 ? (
               <motion.div 
                 key="empty-state"
                 initial={{ opacity: 0 }}
                 animate={{ opacity: 1 }}
                 exit={{ opacity: 0 }}
                 // DIMMED WHITE PANEL: reduced brightness heavily, removed intense glows
                 className="absolute inset-0 bg-[#A0A0A5] rounded-sm"
               >
                  <div className="absolute inset-0 bg-gradient-to-br from-white/30 to-transparent"></div>
                  
                  {/* Page Details (Rulers/Grid Lines subtle) */}
                  <div className="absolute inset-[15px] border border-black/10 flex flex-col pointer-events-none">
                     <div className="flex-1 border-b border-black/10 flex">
                        <div className="flex-1 border-r border-black/10"></div>
                        <div className="flex-1"></div>
                     </div>
                     <div className="flex-[1.5] border-b border-black/10"></div>
                     <div className="flex-1 flex">
                        <div className="flex-[2] border-r border-black/10"></div>
                        <div className="flex-1"></div>
                     </div>
                  </div>

                  {/* Loading Overlay */}
                  {isGenerating && (
                    <motion.div 
                      className="absolute inset-0 bg-[#A0A0A5]/80 backdrop-blur-sm flex flex-col items-center justify-center z-20"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                       <div className="w-16 h-16 rounded-full border-4 border-crimson/30 border-t-crimson animate-spin mb-4"></div>
                       <span className="text-sm font-semibold text-[#1A1A1A] tracking-widest uppercase">Rendering...</span>
                    </motion.div>
                  )}

                  {/* ERROR STATE: Rendered at the BOTTOM of the panel */}
                  {error && !isGenerating && (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="absolute bottom-4 left-4 right-4 bg-red-950/80 border border-red-500/30 backdrop-blur-lg p-3 rounded-lg flex items-start gap-3 z-30 shadow-2xl"
                    >
                       <svg className="w-5 h-5 text-red-400 mt-0.5 flex-shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>
                       <span className="text-red-200 text-xs font-medium leading-relaxed">{error}</span>
                    </motion.div>
                  )}
               </motion.div>
            ) : (
               <motion.div
                 key="generated-page"
                 initial={{ opacity: 0, scale: 0.95 }}
                 animate={{ opacity: 1, scale: 1 }}
                 transition={{ duration: 0.8, ease: "easeOut" }}
                 className="absolute inset-0 bg-[#efe4cd] p-4 border-[6px] border-black"
                    ref={setPageElement}
               >
                           <div className="grid grid-cols-8 grid-rows-8 gap-1.5 h-full w-full p-2">
                              {generatedFrames.map((frame, index) => {
                                 const template = TEMPLATE_BY_STYLE[stylePreset] || TEMPLATE_BY_STYLE.superhero_american;
                                 const rects = generatedFrames.length > 4 ? template.panels6 : template.panels4;
                                 // Fallback if there are more frames than rects
                                 const rect = rects[index % rects.length];
                                 return (
                                    <ComicCell
                                       key={`${frame.id}-${index}`}
                                       frame={frame}
                                       index={index}
                                       rect={rect}
                                       stylePreset={stylePreset}
                                    />
                                 );
                              })}
                           </div>

                           <div className="absolute bottom-1 right-2 text-[8px] md:text-[10px] text-black/60 font-semibold tracking-widest uppercase pointer-events-none z-50 mix-blend-multiply">
                               Generated by AI — TruthInTech Transparent
                            </div>

                  <button
                    type="button"
                    onClick={() => setIsPreviewOpen(true)}
                    className="absolute inset-0 z-20 cursor-zoom-in"
                    aria-label="Open larger page preview"
                  />
               </motion.div>
            )}
          </AnimatePresence>
       </motion.div>

      {isMounted && createPortal(
        <AnimatePresence>
          {generatedFrames.length > 0 && isPreviewOpen && (
                   <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
                      onClick={() => setIsPreviewOpen(false)}
                   >
                      <motion.div
                         initial={{ scale: 0.9, opacity: 0 }}
                         animate={{ scale: 1, opacity: 1 }}
                         exit={{ scale: 0.95, opacity: 0 }}
                         transition={{ duration: 0.2 }}
                         className="relative w-full max-w-[920px] max-h-[90vh]"
                         onClick={(event) => event.stopPropagation()}
                      >
                         <button
                            type="button"
                            onClick={() => setIsPreviewOpen(false)}
                            className="absolute -top-12 right-0 px-3 py-1.5 text-xs font-semibold tracking-wide rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20"
                         >
                            Close
                         </button>
                         <div className="w-full max-h-[90vh] rounded-xl overflow-hidden border border-white/20 shadow-2xl bg-[#efe4cd] p-4">
                                         <div className="grid grid-cols-8 grid-rows-8 gap-2 h-[76vh] w-full p-2">
                                            {generatedFrames.map((frame, index) => {
                                               const template = TEMPLATE_BY_STYLE[stylePreset] || TEMPLATE_BY_STYLE.superhero_american;
                                               const rects = generatedFrames.length > 4 ? template.panels6 : template.panels4;
                                               const rect = rects[index % rects.length];
                                               return (
                                                  <ComicCell
                                                     key={`${frame.id}-preview-${index}`}
                                                     frame={frame}
                                                     index={index}
                                                     rect={rect}
                                                     stylePreset={stylePreset}
                                                  />
                                               );
                                            })}
                                         </div>
                         </div>
                      </motion.div>
                   </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

       {/* Ambient particles and glow effects globally behind object */}
      <div className="absolute inset-0 pointer-events-none opacity-20 bg-[url('/noise.png')] mix-blend-overlay z-0"></div>
    </div>
  );
}
