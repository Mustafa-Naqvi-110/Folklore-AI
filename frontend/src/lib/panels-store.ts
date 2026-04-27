import { supabase } from "./supabase";

export type StoredPanel = {
  id: string;
  title: string;
  genre: string;
  imageUrl: string;
  createdAt: string;
  favorite: boolean;
};

// Internal Supabase Row type mapping
type SupabasePanelRow = {
  id: string;
  user_id: string;
  title: string;
  genre: string;
  image_url: string;
  favorite: boolean;
  created_at: string;
};

function mapRowToPanel(row: SupabasePanelRow): StoredPanel {
  return {
    id: row.id,
    title: row.title,
    genre: row.genre,
    imageUrl: row.image_url,
    createdAt: row.created_at,
    favorite: row.favorite,
  };
}

export async function getStoredPanels(): Promise<StoredPanel[]> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) {
    return [];
  }

  const { data, error } = await supabase
    .from("panels")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) {
    console.error("Error fetching panels:", error);
    return [];
  }

  return (data as SupabasePanelRow[]).map(mapRowToPanel);
}

export async function addStoredPanel(panel: Pick<StoredPanel, "title" | "genre" | "imageUrl" | "createdAt" | "favorite">): Promise<void> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) {
    throw new Error("You must be logged in to save panels to your account.");
  }

  const { error } = await supabase.from("panels").insert({
    user_id: user.user.id,
    title: panel.title,
    genre: panel.genre,
    image_url: panel.imageUrl,
    favorite: panel.favorite,
    created_at: panel.createdAt,
  });

  if (error) {
    console.error("Error inserting panel:", error);
    throw new Error(error.message);
  }
}

export async function toggleStoredPanelFavorite(id: string, currentFavorite: boolean): Promise<StoredPanel[]> {
  const { error } = await supabase
    .from("panels")
    .update({ favorite: !currentFavorite })
    .eq("id", id);
    
  if (error) {
    console.error("Error toggling favorite:", error);
  }
  
  // Return the updated list
  return getStoredPanels();
}

export async function deleteStoredPanel(id: string): Promise<StoredPanel[]> {
  const { error } = await supabase
    .from("panels")
    .delete()
    .eq("id", id);
    
  if (error) {
    console.error("Error deleting panel:", error);
  }
  
  // Return the updated list
  return getStoredPanels();
}

export function derivePanelTitle(prompt: string) {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return "Untitled Panel";
  }
  const words = cleaned.split(" ").slice(0, 5);
  return words.join(" ");
}

export function formatPanelDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }

  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dateStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((dayStart.getTime() - dateStart.getTime()) / 86400000);

  if (diffDays === 0) {
    return "Today";
  }
  if (diffDays === 1) {
    return "Yesterday";
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "2-digit",
  });
}
