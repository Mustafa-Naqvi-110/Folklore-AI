"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import Link from "next/link";

export function StorySections() {
  const { scrollYProgress } = useScroll();

  // Hero (0 - 15%)
  const heroOpacity = useTransform(scrollYProgress, [0, 0.05, 0.1, 0.15], [0, 1, 1, 0]);
  const heroY = useTransform(scrollYProgress, [0, 0.15], [50, -50]);

  // Engineering Reveal (15% - 40%)
  const engOpacity = useTransform(scrollYProgress, [0.15, 0.2, 0.35, 0.4], [0, 1, 1, 0]);
  const engY = useTransform(scrollYProgress, [0.15, 0.4], [50, -50]);

  // Consistency (40% - 65%)
  const conOpacity = useTransform(scrollYProgress, [0.4, 0.45, 0.6, 0.65], [0, 1, 1, 0]);
  const conY = useTransform(scrollYProgress, [0.4, 0.65], [50, -50]);

  // Layouts (65% - 85%)
  const layOpacity = useTransform(scrollYProgress, [0.65, 0.7, 0.8, 0.85], [0, 1, 1, 0]);
  const layY = useTransform(scrollYProgress, [0.65, 0.85], [50, -50]);

  // Reassembly & CTA (85% - 100%)
  const ctaOpacity = useTransform(scrollYProgress, [0.85, 0.9, 1, 1], [0, 1, 1, 1]);
  const ctaY = useTransform(scrollYProgress, [0.85, 1], [50, 0]);

  return (
    <div className="fixed top-0 left-0 w-full h-screen pointer-events-none z-10">
      
      {/* Hero */}
      <motion.div 
        style={{ opacity: heroOpacity, y: heroY }}
        className="absolute inset-0 flex flex-col items-center justify-center text-center px-6"
      >
        <div className="relative pointer-events-auto">
          {/* Subtle Glow Behind */}
          <div className="absolute inset-0 bg-glow-gradient blur-[100px] z-0 opacity-50"></div>
          
          <h1 className="relative font-display font-bold tracking-tighter text-4xl sm:text-6xl md:text-8xl text-transparent bg-clip-text bg-gradient-to-b from-white to-white/70 mb-4 z-10">
            FOLKLORE.AI
          </h1>
          <p className="relative text-xl sm:text-2xl md:text-3xl font-medium text-white mb-4 z-10">
            Capture your thoughts in books.
          </p>
          <p className="relative max-w-2xl mx-auto text-lg text-white/80 z-10">
            Step into a new era of storytelling where your pure imagination manifests within seconds.
          </p>
        </div>
      </motion.div>

      {/* Engineering Reveal */}
      <motion.div 
        style={{ opacity: engOpacity, y: engY }}
        className="absolute inset-0 flex flex-col items-start justify-center px-12 md:px-32"
      >
        <div className="max-w-xl text-left pointer-events-auto">
          <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl md:text-7xl mb-4 md:mb-6 text-white drop-shadow-2xl">
            From thought to panel, instantly.
          </h2>
          <div className="space-y-4 text-sm sm:text-xl text-white/80 drop-shadow-lg">
            <p>Automate your highly manual storyboarding process with our real-time generation engine.</p>
            <p>Every concept is instantly transformed into fully rendered comic panels—hour after hour of drafting eliminated.</p>
          </div>
        </div>
      </motion.div>

      {/* Consistency Engine */}
      <motion.div 
        style={{ opacity: conOpacity, y: conY }}
        className="absolute inset-0 flex flex-col items-end justify-center px-12 md:px-32 text-right"
      >
        <div className="max-w-xl pointer-events-auto">
          <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl md:text-7xl mb-4 md:mb-6 text-white drop-shadow-2xl">
            Rigid consistency, redefined.
          </h2>
          <ul className="space-y-4 text-sm sm:text-xl text-white/80 list-none drop-shadow-lg">
            <li className="flex items-center justify-end gap-3">
              <span className="w-1.5 h-1.5 rounded-full bg-goldenrod shadow-[0_0_8px_#E5A93D]"></span>
              StoryDiffusion technology preserves character identity.
            </li>
            <li className="flex items-center justify-end gap-3">
              <span className="w-1.5 h-1.5 rounded-full bg-goldenrod shadow-[0_0_8px_#E5A93D]"></span>
              Real-time agentic workflows adapt to your spoken narrative.
            </li>
            <li className="flex items-center justify-end gap-3">
              <span className="w-1.5 h-1.5 rounded-full bg-goldenrod shadow-[0_0_8px_#E5A93D]"></span>
              Your protagonist stays pure—no random mutations.
            </li>
          </ul>
        </div>
      </motion.div>

      {/* Layouts */}
      <motion.div 
        style={{ opacity: layOpacity, y: layY }}
        className="absolute inset-0 flex flex-col items-start justify-center px-12 md:px-32"
      >
        <div className="max-w-xl text-left pointer-events-auto">
          <h2 className="font-display font-bold tracking-tight text-3xl sm:text-5xl md:text-7xl mb-4 md:mb-6 text-white drop-shadow-2xl">
            Immersive, god-level layouts.
          </h2>
          <div className="space-y-4 text-sm sm:text-xl text-white/80 drop-shadow-lg">
            <p>High-performance layout engines unlock dynamic framing, depth, and cinematic angles in every scene.</p>
            <p>AI-enhanced computer vision perfectly places speech bubbles, so every dialogue beat hits perfectly.</p>
          </div>
        </div>
      </motion.div>

      {/* CTA */}
      <motion.div 
        style={{ opacity: ctaOpacity, y: ctaY }}
        className="absolute inset-0 flex flex-col items-center justify-center text-center px-6"
      >
        <div className="relative pointer-events-auto">
          <div className="absolute inset-0 bg-glow-gradient blur-[120px] z-0 opacity-60"></div>
          <h2 className="relative font-display font-bold tracking-tighter text-4xl sm:text-6xl md:text-8xl mb-4 text-transparent bg-clip-text bg-gradient-to-b from-white to-goldenrod pb-2 z-10">
            Speak your world into existence.
          </h2>
          <p className="relative text-lg sm:text-2xl font-medium text-white mb-10 z-10 drop-shadow-sm">
            FOLKLORE.AI. Designed for visionaries, crafted for speed.
          </p>
          <div className="relative flex flex-col gap-6 items-center z-10">
            <Link 
              href="/login"
              className="inline-block px-8 py-4 text-lg font-bold text-white bg-gradient-to-r from-crimson to-goldenrod rounded-full hover:shadow-[0_0_30px_rgba(217,56,41,0.6)] transition-all transform hover:scale-105"
            >
              Login to Continue
            </Link>

          </div>
        </div>
      </motion.div>

    </div>
  );
}
