"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import Link from "next/link";

export function Navbar() {
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, 100], [0, 1]);
  const backdropFilter = useTransform(scrollY, [0, 100], ["blur(0px)", "blur(12px)"]);



  return (
    <motion.nav
      style={{ opacity, backdropFilter }}
      className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-8 py-4 bg-black/75 border-b border-white/5 transition-colors"
    >
      <div className="font-display font-bold text-lg tracking-tight text-white/90">
        FOLKLORE.AI
      </div>
      <div>
        <Link 
          href="/login"
          className="inline-block px-5 py-2 text-sm font-semibold text-white bg-gradient-to-r from-crimson to-goldenrod rounded-full hover:shadow-[0_0_15px_rgba(217,56,41,0.5)] transition-shadow"
        >
          Login to Continue
        </Link>
      </div>
    </motion.nav>
  );
}
