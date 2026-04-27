import { Navbar } from "@/components/Navbar";
import { CanvasSequence } from "@/components/CanvasSequence";
import { StorySections } from "@/components/StorySections";

export default function Home() {
  return (
    <>
      <Navbar />
      
      {/* Creates the huge scrollable area for our sequence */}
      <main className="relative bg-[#0A0A0A]" style={{ height: "400vh" }}>
        
        {/* Sticky container that stays in viewport while scrolling through the 400vh height */}
        <CanvasSequence />
        
        {/* Fixed overlays that respond to global scroll progress */}
        <StorySections />
        
      </main>
    </>
  );
}
