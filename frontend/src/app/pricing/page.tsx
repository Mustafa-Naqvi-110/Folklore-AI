"use client";

import { motion } from "framer-motion";
import { StudioNavbar } from "@/components/studio/StudioNavbar";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type PricingTier = {
  name: string;
  price: string;
  tokens: string;
  description: string;
  features: string[];
  recommended?: boolean;
};

const TIERS: PricingTier[] = [
  {
    name: "Creator",
    price: "$9",
    tokens: "5,000",
    description: "Launch your journey into visual storytelling.",
    features: [
      "Access to Fast & Free procedural modes",
      "~25 high-fidelity SDXL generations",
      "Standard queue priority",
    ],
  },
  {
    name: "Studio",
    price: "$29",
    tokens: "20,000",
    description: "For dedicated daily storytellers.",
    recommended: true,
    features: [
      "Access to premium StoryDiffusion models",
      "Consistent character retention enabled",
      "~150 high-fidelity SDXL generations",
      "High queue priority",
    ],
  },
  {
    name: "Cinematic",
    price: "$99",
    tokens: "100,000",
    description: "The complete limitless production suite.",
    features: [
      "Unrestricted access to all top-tier models",
      "Unlimited ultra-HD Replicate generations",
      "Instant priority rendering",
      "Dedicated creative support",
    ],
  },
];

export default function PricingPage() {
  const [username, setUsername] = useState<string | null>(null);
  const [isPurchasing, setIsPurchasing] = useState(false);

  useEffect(() => {
    let isCancelled = false;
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

  const handlePurchase = async (tierName: string, tokensString: string) => {
     if (isPurchasing) return;
     setIsPurchasing(true);
     try {
       const tokensToAdd = parseInt(tokensString.replace(/,/g, ''), 10);
       const { data: { session } } = await supabase.auth.getSession();
       if (!session?.user) throw new Error("You must be logged in to purchase credits.");
       
       const { data: profile } = await supabase.from('profiles').select('tokens').eq('id', session.user.id).single();
       const newTokens = (profile?.tokens || 0) + tokensToAdd;
       
       const { error } = await supabase.from('profiles').update({ tokens: newTokens }).eq('id', session.user.id);
       if (error) {
          throw new Error("Unable to update tokens. Make sure you ran the profiles tracking SQL schema! ");
       }
       
       alert(`💳 Payment Successful!\n\nYou have purchased the ${tierName} tier. Added ${tokensToAdd.toLocaleString()} tokens to your account.`);
     } catch (err) {
       alert("Transaction Simulation Failed: " + (err instanceof Error ? err.message : "Unknown error"));
     } finally {
       setIsPurchasing(false);
     }
  };

  return (
    <main className="relative min-h-screen bg-[#0A0A0A] overflow-hidden flex flex-col font-sans">
      
      {/* Cinematic Background Setup */}
      <div 
        className="fixed inset-0 z-0 bg-cover bg-center opacity-30 mix-blend-screen"
        style={{ backgroundImage: "url('/frames/ezgif-frame-001.jpg')" }}
      ></div>
      <div className="fixed inset-0 z-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/90 to-[#0A0A0A]/40 mix-blend-multiply"></div>
      
      {/* Decorative Glow */}
      <div className="absolute top-[-10%] left-[20%] w-[60%] h-[40%] bg-goldenrod/20 blur-[150px] rounded-full pointer-events-none opacity-50"></div>
      <div className="absolute bottom-[-10%] right-[10%] w-[50%] h-[50%] bg-crimson/20 blur-[150px] rounded-full pointer-events-none opacity-40"></div>

      <StudioNavbar />

      <div className="relative z-10 w-full max-w-7xl mx-auto px-6 pt-32 pb-24 flex-1 flex flex-col justify-center items-center">
        
        {/* Header Section */}
        <motion.div 
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="text-center max-w-3xl mb-16"
        >
          <h1 className="font-display text-5xl md:text-6xl font-black tracking-tighter mb-4 text-white">
            Fuel Your <span className="text-transparent bg-clip-text bg-gradient-to-r from-goldenrod to-crimson">Story</span>
          </h1>
          <p className="text-white/60 text-lg md:text-xl leading-relaxed">
            Folklore natively interfaces with high-end ML clusters on Replicate to guarantee stunning, character-consistent visual renders. Purchase tokens to power these cinematic models.
          </p>
        </motion.div>

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 w-full max-w-6xl">
          {TIERS.map((tier, index) => (
            <motion.div
              key={tier.name}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.6, delay: index * 0.15 + 0.2, ease: "easeOut" }}
              className={`relative group rounded-3xl backdrop-blur-2xl p-8 flex flex-col h-full bg-[#121216]/60 border ${
                tier.recommended ? "border-goldenrod/50 shadow-[0_0_40px_rgba(216,178,75,0.15)]" : "border-white/10"
              }`}
            >
              {/* Card Hover Glow */}
              <div className={`absolute inset-0 rounded-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none ${
                tier.recommended ? "bg-gradient-to-b from-goldenrod/5 to-transparent" : "bg-gradient-to-b from-white/5 to-transparent"
              }`}></div>

              {tier.recommended && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-gradient-to-r from-goldenrod to-crimson rounded-full text-[10px] font-bold text-white tracking-widest uppercase shadow-lg">
                  Most Popular
                </div>
              )}

              <div className="mb-8">
                <h3 className="font-display text-2xl font-bold text-white mb-2">{tier.name}</h3>
                <p className="text-white/50 text-sm h-10">{tier.description}</p>
              </div>

              <div className="mb-8 flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tight text-white">{tier.price}</span>
                <span className="text-goldenrod font-semibold">/ {tier.tokens} tokens</span>
              </div>

              <ul className="space-y-4 mb-10 flex-1">
                {tier.features.map((feature, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <svg className={`w-5 h-5 mt-0.5 shrink-0 ${tier.recommended ? "text-goldenrod" : "text-white/40"}`} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    <span className="text-sm font-medium text-white/80">{feature}</span>
                  </li>
                ))}
              </ul>

              <button 
                type="button"
                className={`w-full py-4 rounded-xl font-bold transition-all relative overflow-hidden group/btn disabled:opacity-50 ${
                  tier.recommended 
                    ? "bg-gradient-to-r from-goldenrod to-crimson text-white shadow-xl hover:shadow-[0_0_20px_rgba(216,178,75,0.4)] hover:scale-[1.02]" 
                    : "bg-white/10 text-white hover:bg-white/20 hover:scale-[1.02]"
                }`}
                disabled={isPurchasing}
                onClick={() => {
                  if (!username || username === "Guest") {
                    window.location.href = "/login";
                  } else {
                    void handlePurchase(tier.name, tier.tokens);
                  }
                }}
              >
                <div className="absolute inset-0 bg-white/20 translate-y-full group-hover/btn:translate-y-0 transition-transform duration-300 pointer-events-none"></div>
                {isPurchasing && username && username !== "Guest" ? "Processing..." : (username && username !== "Guest" ? "Purchase Flow" : "Sign In to Buy")}
              </button>
            </motion.div>
          ))}
        </div>

      </div>
    </main>
  );
}
