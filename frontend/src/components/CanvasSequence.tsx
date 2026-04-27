"use client";

import { useEffect, useRef, useState } from "react";
import { useScroll, useTransform, useMotionValueEvent } from "framer-motion";

export function CanvasSequence() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [images, setImages] = useState<HTMLImageElement[]>([]);
  const { scrollYProgress } = useScroll(); 

  const frameCount = 240;
  
  // Maps 0-1 page scroll progress to 1-240 frame index
  const frameIndex = useTransform(scrollYProgress, [0, 1], [1, frameCount]);

  useEffect(() => {
    const loadedImages: HTMLImageElement[] = new Array(frameCount).fill(null);
    let isCancelled = false;
    
    // 1. Instantly load the first 10 frames to ensure scrolling is smooth immediately
    for (let i = 1; i <= Math.min(10, frameCount); i++) {
        const img = new Image();
        const frameNum = i.toString().padStart(3, '0');
        img.src = `/frames/ezgif-frame-${frameNum}.jpg`;
        loadedImages[i - 1] = img;
    }

    // 2. Defer the rest to prioritize Next.js hydration and navigation clicks
    setTimeout(() => {
      if (isCancelled) return;
      let currentIndex = 11;
      
      const loadNextBatch = () => {
         if (isCancelled || currentIndex > frameCount) return;
         // Load in batches of 15 to avoid suffocating the browser's 6-connection limit
         const end = Math.min(currentIndex + 14, frameCount);
         for (let i = currentIndex; i <= end; i++) {
            const img = new Image();
            const frameNum = i.toString().padStart(3, '0');
            img.src = `/frames/ezgif-frame-${frameNum}.jpg`;
            loadedImages[i - 1] = img;
         }
         currentIndex = end + 1;
         setTimeout(loadNextBatch, 150); // Pause briefly between batches
      };
      
      loadNextBatch();
    }, 800); // Wait 800ms before starting the massive download queue

    setImages(loadedImages);
    
    // Draw the first frame immediately
    const firstImg = new Image();
    firstImg.src = "/frames/ezgif-frame-001.jpg";
    firstImg.onload = () => renderFrame(firstImg);
    
    return () => { isCancelled = true; };
  }, []);

  const renderFrame = (img: HTMLImageElement) => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Fast handle for high DPI displays
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    
    const dpr = window.devicePixelRatio || 1;
    
    if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
    }

    ctx.clearRect(0, 0, rect.width, rect.height);
    
    const hRatio = rect.width / img.width;
    const vRatio = rect.height / img.height;
    const ratio = Math.max(hRatio, vRatio);
    const centerShift_x = (rect.width - img.width * ratio) / 2;
    const centerShift_y = (rect.height - img.height * ratio) / 2;
    
    ctx.drawImage(img, 0, 0, img.width, img.height,
                      centerShift_x, centerShift_y, img.width * ratio, img.height * ratio);
  };

  useMotionValueEvent(frameIndex, "change", (latest) => {
    if (images.length > 0) {
      const idx = Math.min(frameCount - 1, Math.max(0, Math.floor(latest) - 1));
      if (images[idx] && images[idx].complete) {
        renderFrame(images[idx]);
      }
    }
  });

  // Re-render frame on resize
  useEffect(() => {
    const handleResize = () => {
       const currentIdx = Math.min(frameCount - 1, Math.max(0, Math.floor(frameIndex.get()) - 1));
       if (images[currentIdx]?.complete) {
          renderFrame(images[currentIdx]);
       }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [images, frameIndex]);

  return (
    <div className="sticky top-0 w-full h-screen overflow-hidden bg-[#0A0A0A]">
      <canvas 
        ref={canvasRef} 
        style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
      />
    </div>
  );
}
