import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0A0A0A",
        foreground: "#FFFFFF",
        secondary: "#121216",
        crimson: "#D93829",
        goldenrod: "#E5A93D",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "sans-serif"],
        display: ["var(--font-inter)", "sans-serif"],
      },
      backgroundImage: {
        'glow-gradient': 'radial-gradient(circle at center, #1A0A0A 0%, #0A0A0A 70%)',
      }
    },
  },
  plugins: [],
};
export default config;
