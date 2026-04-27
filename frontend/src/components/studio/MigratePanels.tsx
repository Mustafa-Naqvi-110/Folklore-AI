"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

import { StoredPanel } from "@/lib/panels-store";

export function MigratePanels({ onMigrated }: { onMigrated: () => void }) {
  const [oldPanels, setOldPanels] = useState<Partial<StoredPanel>[]>([]);
  const [isMigrating, setIsMigrating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("folklore_panels_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setOldPanels(parsed);
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  if (oldPanels.length === 0) return null;

  async function handleMigrate() {
    setIsMigrating(true);
    setError(null);
    try {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) {
         throw new Error("You must be logged in to migrate panels.");
      }

      for (const panel of oldPanels) {
         await supabase.from("panels").insert({
           user_id: user.user.id,
           title: panel.title || "Untitled Panel",
           genre: panel.genre || "Cinematic",
           image_url: panel.imageUrl,
           favorite: panel.favorite || false,
           created_at: panel.createdAt || new Date().toISOString(),
         });
      }

      window.localStorage.removeItem("folklore_panels_v1");
      setOldPanels([]);
      onMigrated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to migrate.");
    } finally {
      setIsMigrating(false);
    }
  }

  return (
    <div className="mb-8 p-6 bg-goldenrod/10 border border-goldenrod/30 rounded-2xl flex items-center justify-between">
      <div>
         <h3 className="text-goldenrod font-bold text-lg mb-1">Found {oldPanels.length} legacy panels!</h3>
         <p className="text-white/70 text-sm">We found panels saved in your browser&apos;s local history. Click the button to securely back them up to your new cloud database.</p>
         {error && <p className="text-rose-400 text-sm font-semibold mt-2">{error}</p>}
      </div>
      <button
        onClick={handleMigrate}
        disabled={isMigrating}
        className="px-6 py-3 shrink-0 bg-gradient-to-r from-goldenrod to-crimson text-white font-bold rounded-xl shadow-lg hover:opacity-90 disabled:opacity-50"
      >
         {isMigrating ? "Migrating..." : "Migrate Old Panels"}
      </button>
    </div>
  );
}
