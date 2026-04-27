"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { StudioNavbar } from "@/components/studio/StudioNavbar";
import { MigratePanels } from "@/components/studio/MigratePanels";
import { supabase } from "@/lib/supabase";
import {
  deleteStoredPanel,
  formatPanelDate,
  getStoredPanels,
  toggleStoredPanelFavorite,
  type StoredPanel,
} from "@/lib/panels-store";

type PanelFilter = "all" | "favorites";

export default function MyPanelsPage() {
  const [panels, setPanels] = useState<StoredPanel[]>([]);
  const [filter, setFilter] = useState<PanelFilter>("all");
  const [selectedPanel, setSelectedPanel] = useState<StoredPanel | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    setIsMounted(true);
    let isCancelled = false;

    getStoredPanels().then((data) => {
      if (!isCancelled) setPanels(data);
    });

    const loadSession = async () => {
      const { data } = await supabase.auth.getUser();
      if (!isCancelled && data.user) {
        setUsername(data.user.email || "Guest");
      }
    };

    void loadSession();
    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedPanel) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedPanel]);

  const visiblePanels = useMemo(() => {
    if (filter === "favorites") {
      return panels.filter((panel) => panel.favorite);
    }
    return panels;
  }, [filter, panels]);

  async function handleToggleFavorite(panelId: string) {
    const p = panels.find((p) => p.id === panelId);
    if (!p) return;
    const nextPanels = await toggleStoredPanelFavorite(panelId, p.favorite);
    setPanels(nextPanels);
  }

  async function handleDeletePanel(panelId: string) {
    const nextPanels = await deleteStoredPanel(panelId);
    setPanels(nextPanels);
    if (selectedPanel?.id === panelId) {
      setSelectedPanel(null);
    }
  }

  function getImageDownloadEndpoint(imageUrl: string) {
    if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
      return `/api/image-proxy?url=${encodeURIComponent(imageUrl)}`;
    }
    return imageUrl;
  }

  async function downloadPanel(panel: StoredPanel) {
    try {
      setDownloadError(null);
      const response = await fetch(getImageDownloadEndpoint(panel.imageUrl), {
        method: "GET",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Download failed.");
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${(panel.title || "panel").replace(/[^a-z0-9-_ ]/gi, "").trim() || "panel"}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "Download failed.");
    }
  }

  return (
    <main className="relative min-h-screen bg-[#0A0A0A] overflow-auto flex flex-col font-sans">
      
      {/* Background Setup */}
      <div 
        className="fixed inset-0 z-0 bg-cover bg-center opacity-30 mix-blend-screen"
        style={{ backgroundImage: "url('/frames/ezgif-frame-001.jpg')" }}
      ></div>
      <div className="fixed inset-0 z-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/90 to-[#0A0A0A]/80"></div>

      <StudioNavbar />

      <div className="relative z-10 w-full max-w-7xl mx-auto px-6 pt-32 pb-24 flex-1 flex flex-col">
         
         <motion.div 
           initial={{ opacity: 0, y: -20 }}
           animate={{ opacity: 1, y: 0 }}
           transition={{ duration: 0.6 }}
           className="mb-12 flex flex-col md:flex-row md:items-end justify-between gap-6"
         >
           <div>
             <h1 className="font-display text-4xl md:text-5xl font-black tracking-tight mb-2 text-white">
               My <span className="text-transparent bg-clip-text bg-gradient-to-r from-goldenrod to-crimson">Panels</span>
             </h1>
             <p className="text-white/50 text-lg">Your cinematic creations, archived in the void.</p>
           </div>
           
           <div className="flex flex-col items-start md:items-end gap-3">
             <p className="text-white font-black text-2xl md:text-3xl tracking-tight">
               {username || "Guest"}
             </p>
             <div className="flex bg-[#121216]/80 backdrop-blur-xl border border-white/10 rounded-xl p-1 shadow-2xl">
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className={`px-5 py-2 text-sm font-medium rounded-lg transition-all ${filter === "all" ? "bg-white/10 text-white shadow-sm" : "text-white/50 hover:text-white/80"}`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("favorites")}
                  className={`px-5 py-2 text-sm font-medium rounded-lg transition-all ${filter === "favorites" ? "bg-white/10 text-white shadow-sm" : "text-white/50 hover:text-white/80"}`}
                >
                  Favorites
                </button>
             </div>
           </div>
         </motion.div>

         <MigratePanels onMigrated={() => {
            getStoredPanels().then(setPanels);
         }} />

         {downloadError ? <p className="mb-6 text-sm text-rose-300">{downloadError}</p> : null}

         {/* Grid Gallery */}
         <motion.div 
           initial={{ opacity: 0 }}
           animate={{ opacity: 1 }}
           transition={{ duration: 0.8, delay: 0.2 }}
           className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8"
         >
            {visiblePanels.map((panel, i) => (
              <motion.div 
                key={panel.id}
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.1 * i }}
                className="group relative bg-[#121216]/40 backdrop-blur-md rounded-2xl border border-white/5 overflow-hidden shadow-2xl hover:border-white/20 transition-all hover:-translate-y-1 cursor-pointer"
                onClick={() => setSelectedPanel(panel)}
              >
                  {/* Subtle hover gradient */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent z-10 opacity-60 group-hover:opacity-80 transition-opacity"></div>
                  
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#050505]">
                     <div className="absolute inset-0 transition-transform duration-700 group-hover:scale-105 flex items-center justify-center p-2">
                        <img 
                          src={panel.imageUrl} 
                          alt={panel.title}
                          className="max-w-full max-h-full object-contain drop-shadow-md" 
                        />
                     </div>
                  </div>
                  
                  <div className="absolute bottom-0 left-0 right-0 p-5 z-20 flex flex-col justify-end">
                     <div className="flex justify-between items-end mb-1">
                        <h3 className="text-white font-bold text-lg tracking-wide group-hover:text-goldenrod transition-colors">{panel.title}</h3>
                        <span className="text-xs font-semibold text-white/40 uppercase tracking-widest">{formatPanelDate(panel.createdAt)}</span>
                     </div>
                     <div className="flex items-center space-x-2">
                        <span className="px-2 py-0.5 rounded-md bg-white/10 backdrop-blur-xl border border-white/10 text-[10px] text-white/70 uppercase tracking-wider">
                          {panel.genre}
                        </span>
                     </div>
                  </div>

                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleDeletePanel(panel.id);
                    }}
                    className="absolute bottom-4 right-4 z-30 text-base leading-none px-2 py-1 rounded-md bg-black/50 border border-white/10 hover:bg-red-900/50 transition-colors"
                    aria-label="Delete panel"
                    title="Delete panel"
                  >
                    🗑️
                  </button>
                  
                  {/* Hover action overlay */}
                  <div className="absolute top-4 right-4 z-20 opacity-0 group-hover:opacity-100 transition-opacity flex space-x-2">
                     <button
                        type="button"
                        onClick={async (event) => {
                          event.stopPropagation();
                          await downloadPanel(panel);
                        }}
                        className="p-2 bg-black/50 backdrop-blur-xl rounded-full text-white/70 hover:text-white hover:bg-black/80 transition-all"
                     >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                     </button>
                     <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          void handleToggleFavorite(panel.id);
                        }}
                        className={`p-2 bg-black/50 backdrop-blur-xl rounded-full transition-all ${panel.favorite ? "text-crimson hover:text-crimson/80" : "text-white/70 hover:text-crimson"}`}
                     >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill={panel.favorite ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
                     </button>
                  </div>
              </motion.div>
            ))}

            {visiblePanels.length === 0 && (
              <div className="col-span-full rounded-2xl border border-white/10 bg-[#121216]/50 backdrop-blur-xl p-10 text-center text-white/60">
                {filter === "favorites" ? "No favorite panels yet." : "No panels created yet. Generate one from Studio."}
              </div>
            )}
         </motion.div>

         {isMounted && createPortal(
           <AnimatePresence>
             {selectedPanel && (
               <motion.div
                 initial={{ opacity: 0 }}
                 animate={{ opacity: 1 }}
                 exit={{ opacity: 0 }}
                 className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
                 onClick={() => setSelectedPanel(null)}
               >
                 <motion.div
                   initial={{ scale: 0.92, opacity: 0 }}
                   animate={{ scale: 1, opacity: 1 }}
                   exit={{ scale: 0.96, opacity: 0 }}
                   transition={{ duration: 0.2 }}
                   className="relative w-full max-w-[980px]"
                   onClick={(event) => event.stopPropagation()}
                 >
                   <button
                     type="button"
                     onClick={() => setSelectedPanel(null)}
                     className="absolute -top-12 right-0 px-3 py-1.5 text-xs font-semibold tracking-wide rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20"
                   >
                     Close
                   </button>
                   <div className="rounded-2xl overflow-hidden border border-white/20 bg-black shadow-2xl">
                     {/* eslint-disable-next-line @next/next/no-img-element */}
                     <img src={selectedPanel.imageUrl} alt={selectedPanel.title} className="w-full max-h-[88vh] object-contain mx-auto" />
                   </div>
                 </motion.div>
               </motion.div>
             )}
           </AnimatePresence>,
           document.body
         )}

      </div>
    </main>
  );
}
