"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/lib/supabase";

export function StudioNavbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [tokens, setTokens] = useState<number | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchTokens = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user && isMounted) {
        const { data, error } = await supabase.from('profiles').select('tokens').eq('id', session.user.id).single();
        if (data && isMounted) {
          setTokens(data.tokens);
        }
        if (error) {
           console.error("Token fetch failed. You might need to run the profile SQL schema!", error);
        }
      }
    };
    void fetchTokens();
    
    // Setup realtime listener for instant token updates 
    const channel = supabase.channel('token_updates')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
         if (payload.new && payload.new.tokens !== undefined && isMounted) {
            setTokens(payload.new.tokens);
         }
      })
      .subscribe();

    return () => { 
      isMounted = false; 
      void supabase.removeChannel(channel);
    };
  }, []);

  async function handleLogout() {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);
    try {
      await supabase.auth.signOut();
      document.cookie = `folklore_access_token_v2=; path=/; max-age=0; SameSite=Lax`;
      document.cookie = `folklore_refresh_token_v2=; path=/; max-age=0; SameSite=Lax`;
    } finally {
      setIsOpen(false);
      setIsLoggingOut(false);
      window.location.href = "/login";
    }
  }

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 px-6 py-4 flex items-center justify-between">
      {/* Left: Logo */}
      <Link href="/" className="mr-6 font-display font-bold text-2xl tracking-widest hover:opacity-80 transition-opacity uppercase bg-clip-text text-transparent bg-gradient-to-r from-goldenrod to-crimson">
        FOLKLORE.AI
      </Link>

      {/* Right: Menu Toggle & Resources */}
      <div className="relative flex items-center gap-4">
        {tokens !== null && (
          <div className="hidden md:flex items-center gap-2 px-4 py-2 bg-[#121216]/50 backdrop-blur-xl border border-white/10 rounded-full shadow-lg">
             <span className="text-xl">🪙</span>
             <span className="font-bold text-white tracking-tight">{tokens.toLocaleString()}</span>
             <span className="text-xs text-white/50 uppercase tracking-widest font-bold">Tokens</span>
          </div>
        )}

        <button 
          onClick={() => setIsOpen(!isOpen)}
          className="p-2 bg-[#121216]/50 backdrop-blur-xl border border-white/10 rounded-full text-white hover:bg-white/10 transition-all shadow-lg"
        >
          {isOpen ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>
          )}
        </button>

        {/* Dropdown Menu */}
        <AnimatePresence>
          {isOpen && (
            <motion.div 
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="absolute top-full right-0 mt-2 w-72 origin-top-right bg-[#121216]/90 backdrop-blur-2xl border border-white/10 shadow-2xl rounded-2xl p-2 z-50"
            >
               <div className="absolute -inset-[1px] bg-gradient-to-br from-white/10 to-transparent rounded-2xl z-0 pointer-events-none"></div>
               
               <div className="relative z-10 flex flex-col space-y-1">
                 <Link href="/panels" className="px-4 py-3 text-sm font-medium text-white/90 hover:text-white hover:bg-white/5 rounded-xl transition-colors flex items-center gap-3">
                   <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
                   My Panels
                 </Link>
                 
                 <Link href="/pricing" className="px-4 py-3 text-sm font-medium text-transparent bg-clip-text bg-gradient-to-r from-goldenrod to-crimson hover:bg-white/5 rounded-xl transition-colors flex items-center gap-3">
                   <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="url(#goldGradient)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                     <defs>
                       <linearGradient id="goldGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                         <stop offset="0%" stopColor="#d8b24b" />
                         <stop offset="100%" stopColor="#d93829" />
                       </linearGradient>
                     </defs>
                     <circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/>
                   </svg>
                   Get Tokens
                 </Link>
                 
                 <div className="h-px bg-white/10 my-1 mx-2"></div>
                 
                 <button
                   type="button"
                   onClick={handleLogout}
                   disabled={isLoggingOut}
                   className="px-4 py-3 text-sm font-medium text-[#D93829] hover:bg-[#D93829]/10 rounded-xl transition-colors flex items-center gap-3 w-full text-left disabled:opacity-60 disabled:cursor-not-allowed"
                 >
                   <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
                   {isLoggingOut ? "Logging out..." : "Logout"}
                 </button>
               </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </nav>
  );
}
