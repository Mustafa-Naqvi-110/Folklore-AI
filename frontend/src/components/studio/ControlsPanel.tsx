"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ 0?: { transcript?: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionLike;

interface ControlsPanelProps {
  isGenerating: boolean;
  onGenerate: (prompt: string) => void;
  stylePreset: string;
  onStylePresetChange: (stylePreset: string) => void;
}

export function ControlsPanel({
  isGenerating,
  onGenerate,
  stylePreset,
  onStylePresetChange,
}: ControlsPanelProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recordingBasePromptRef = useRef("");
  const finalTranscriptRef = useRef("");

  function mergeVoicePrompt(base: string, finalText: string, interimText = "") {
    const pieces = [base.trim(), finalText.trim(), interimText.trim()].filter(Boolean);
    return pieces.join(" ").replace(/\s+/g, " ").trim();
  }

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
    };
  }, []);

  function toggleVoiceRecording() {
    if (isGenerating) {
      return;
    }

    if (isRecording) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setIsRecording(false);
      return;
    }

    const browserWindow = window as Window & {
      webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
      SpeechRecognition?: SpeechRecognitionConstructorLike;
    };
    const SpeechRecognitionImpl = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionImpl) {
      setRecordingError("Voice input is not supported in this browser.");
      return;
    }

    const recognition = new SpeechRecognitionImpl();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = true;

    recognition.onstart = () => {
      setRecordingError(null);
      recordingBasePromptRef.current = prompt;
      finalTranscriptRef.current = "";
      setIsRecording(true);
    };

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const text = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalChunk += text;
        } else {
          interimChunk += text;
        }
      }

      if (finalChunk.trim()) {
        finalTranscriptRef.current = `${finalTranscriptRef.current} ${finalChunk}`.trim();
      }

      setPrompt(mergeVoicePrompt(recordingBasePromptRef.current, finalTranscriptRef.current, interimChunk));
    };

    recognition.onerror = () => {
      setRecordingError("Could not capture voice input. Please try again.");
      setIsRecording(false);
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      setPrompt(mergeVoicePrompt(recordingBasePromptRef.current, finalTranscriptRef.current));
      setIsRecording(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  return (
    <div className="flex flex-col justify-center h-full max-w-xl pr-12 relative z-10 w-full pl-6 lg:pl-16 pt-28 lg:pt-32">
      
      {/* Typographic Introduction */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.1 }}
      >
        <h1 className="font-display text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-6 bg-clip-text text-transparent bg-gradient-to-r from-goldenrod to-crimson pb-2">
          Command the Narrative.
        </h1>
      </motion.div>

      {/* Input Container */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
        className="relative group"
      >
        <div className="absolute -inset-[1px] bg-gradient-to-r from-white/10 via-white/5 to-transparent rounded-3xl z-0 pointer-events-none transition-opacity opacity-50 group-hover:opacity-100"></div>
        
        <div className="relative bg-[#121216]/60 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 shadow-2xl flex flex-col space-y-4">
          
          <div className="flex gap-4 mb-2">
            {/* Voice Invocation Toggle */}
            <button 
              onClick={toggleVoiceRecording}
              disabled={isGenerating}
              className={`flex-shrink-0 w-16 h-16 rounded-2xl bg-black/40 border flex items-center justify-center relative transition-all overflow-hidden ${isGenerating ? 'opacity-50 cursor-not-allowed border-white/5' : 'border-white/5 cursor-pointer hover:bg-black/60'}`}
            >
               {/* Pulsing Glow Background */}
               {isRecording && !isGenerating && (
                 <motion.div 
                   animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0.8, 0.5] }}
                   transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                   className="absolute inset-0 bg-gradient-to-br from-goldenrod/40 to-crimson/40 blur-xl pointer-events-none"
                 />
               )}
               
               <svg 
                 xmlns="http://www.w3.org/2000/svg" 
                 width="28" height="28" viewBox="0 0 24 24" fill="none" 
                 stroke={isRecording && !isGenerating ? "#E5A93D" : "rgba(255,255,255,0.7)"} 
                 strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                 className="relative z-10 transition-colors"
               >
                 <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>
               </svg>
            </button>

            {/* Text Fallback */}
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={isGenerating}
              placeholder={stylePreset === "mythic_fantasy" ? "Describe your custom genre and scene precisely..." : "Speak your scene, or type here..."}
              className="flex-1 bg-transparent border-none resize-none text-white/90 placeholder:text-white/30 focus:outline-none focus:ring-0 text-lg sm:text-lg min-h-[80px] disabled:opacity-50"
            />
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-white/5">
            
             <div className="flex items-center space-x-4">
               {/* Generate Button on Bottom Left */}
               <button 
                  onClick={() => onGenerate(prompt)}
                  disabled={isGenerating}
                  className={`relative group overflow-hidden rounded-xl px-6 py-2.5 font-bold text-white text-sm transition-all shadow-lg ${isGenerating ? 'opacity-80 cursor-wait' : 'hover:scale-[1.03] active:scale-[0.98]'}`}
               >
                  <div className="absolute inset-0 bg-gradient-to-r from-crimson to-goldenrod opacity-90 group-hover:opacity-100 transition-opacity"></div>
                  <span className="relative z-10 flex items-center justify-center gap-2 tracking-wide">
                    {isGenerating ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-1 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Manifesting
                      </>
                    ) : (
                      <>
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21 21-6-6m6 6v-4.8m0 4.8h-4.8"/><path d="M3 16.2V21m0 0h4.8M3 21l6-6"/><path d="M21 7.8V3m0 0h-4.8M21 3l-6 6"/><path d="M3 7.8V3m0 0h4.8M3 3l6 6"/></svg>
                        Manifest
                      </>
                    )}
                  </span>
               </button>

               {/* Listening Indicator */}
               {isRecording && !isGenerating && (
                 <div className="flex items-center space-x-2">
                   <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-crimson opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-crimson"></span>
                   </span>
                   <span className="text-[10px] font-bold text-crimson tracking-wider uppercase hidden sm:inline-block">Listening</span>
                 </div>
               )}
             </div>

             {/* Style Selector on Bottom Right */}
             <div className="flex items-center gap-2">
               <div className="relative">
                 <select 
                  value={stylePreset}
                  onChange={(e) => onStylePresetChange(e.target.value)}
                  disabled={isGenerating}
                  className="appearance-none bg-black/40 border border-white/10 rounded-xl px-4 py-2.5 pr-10 text-xs sm:text-sm font-medium text-white/70 hover:text-white/90 hover:bg-black/60 focus:outline-none cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed outline-none"
                 >
                   <option value="manga_japanese">Manga</option>
                   <option value="noir">Noir</option>
                   <option value="franco_belgian">Vintage</option>
                   <option value="superhero_american">Cinematic</option>
                   <option value="sci_fi_neon">Cyberpunk</option>
                   <option value="mythic_fantasy">Fantasy</option>
                   <option value="horror_gothic">Horror</option>
                   <option value="watercolor_storybook">Storybook</option>
                 </select>
                 <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-white/40">
                   <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                 </div>
               </div>

             </div>
          </div>
          {recordingError ? <p className="text-xs text-rose-300">{recordingError}</p> : null}
        </div>
      </motion.div>

    </div>
  );
}
