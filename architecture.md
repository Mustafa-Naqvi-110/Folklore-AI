# Folklore.AI: Comprehensive System Architecture

## 1. Executive Summary

Folklore.AI is a premium, cinematic scrollytelling and AI-native generation platform structured as a split-stack web application. It consists of a modern, heavily animated frontend built with **Next.js 14 (App Router)** and a powerful **FastAPI** backend that acts as an orchestration and ML-inference layer. 

The core value proposition is the generation of comic-style narrative panels, driven by user prompts. The platform provides a hybrid "fast/free mode" using procedural drawing and external APIs (Pollinations, Together), as well as local GPU-accelerated inference pipelines using `diffusers` directly handling Stable Diffusion XL (SDXL) and StoryDiffusion for character consistency.

---

## 2. Global Infrastructure & Deployment

The system is containerized using **Docker Compose**, providing isolated yet networked services.
- `docker-compose.yml`: Defines two primary services:
  - `backend`: Built from `./backend`, runs on port `8000`, imports the shared `.env`.
  - `frontend`: Built from `./frontend`, runs on port `3000`, maps `BACKEND_BASE_URL` to the backend container, and exposes `NEXT_PUBLIC_BACKEND_BASE_URL` to `localhost:8000` for client-side fetches.
  - The frontend `depends_on` the backend.

---

## 3. Backend Architecture (FastAPI + Python ML Stack)

The backend is a robust AI inference engine and API server located in `backend/`. It utilizes Python 3 with FastAPI and Uvicorn.

### 3.1. Key Dependencies (`requirements.txt`)
- **Web Framework:** `fastapi` (0.115.12), `uvicorn[standard]` (0.34.0), `python-multipart`.
- **Machine Learning & Generation:** `diffusers` (0.32.2), `transformers` (4.49.0), `accelerate` (1.4.0), `torch` (2.6.0). 
- **LLM/Orchestration:** `langgraph`, `langchain-core`, `langchain-groq`, `groq`.
- **RAG/Embeddings:** `chromadb`, `sentence-transformers`.
- **Vision & Image Processing:** `opencv-python-headless`, `ultralytics` (YOLO for layout parsing), `numpy`, `Pillow`.
- **Export & Utility:** `fpdf2` (PDF export), `PyJWT` (auth tokens), `pyngrok` (tunnels).

### 3.2. Core Modules
- **`orchestrator.py` (Narrative Generation Engine)**
  - Acts as a local, free-mode narrative orchestrator without paid LLM API dependency.
  - Generates scripts (`ScriptPayload`) via procedural string parsing and regex based on user prompts.
  - Capable of slicing a user prompt into `style`, `story`, `subject`, and `genre`.
  - Determines panel count (`_auto_panel_count`), derives camera angles ("dynamic medium shot", "kinetic action shot"), and creates `visual_description` prompts and short dialogue strings.
  
- **`image_worker.py` (The Heart of the ML Pipeline)**
  - `SDXLWorker`: A massive controller handling multiple fallback chains for image generation.
  - **Generation Strategies:**
    1. **Fast Placeholder (`_generate_fast_placeholder`):** Procedurally draws comic art using Python `Pillow` (PIL) `ImageDraw`! It draws characters (monkey, robot, detective, hero), action lines, halftone patterns, and suns via pure math to provide instantaneous debug/free-tier placeholders.
    2. **Pollinations AI (`_generate_via_pollinations`):** Uses the free `image.pollinations.ai` endpoint with Flux models.
    3. **Together API (`_generate_via_together_repo_model`):** Interacts with Together XYZ for high-fidelity generation.
    4. **Local HuggingFace Fallback (`_generate_via_hf_fallback`):** Hits the HF Router API.
    5. **Local Diffusers Pipeline (`_generate_primary`):** Loads SDXL (`stabilityai/stable-diffusion-xl-base-1.0`) natively via `torch.float16`, injecting a LoRA (`SDXL-Lightning` 8-step), and utilizes a StoryDiffusion adapter for character consistency across panels.
  - Handles prompt composition: Merges negative prompts, appends genre-specific prompt engineering (e.g., *“futuristic production design, cinematic neon rim light...”* for sci-fi).
  
- **`storydiffusion_csa.py` (StoryDiffusion Consistency)**
  - Monkey-patches the UNet attention mechanisms in the diffusers library (`patch_unet_attention_with_consistency`). This allows the model to reference earlier generated character images, preserving character identity across multiple comic panels (Consistent Self-Attention).
  
- **`layout_engine.py` / `omost_engine.py`**
  - Manages spatial composition. Evaluates bubble coordinates (`find_bubble_coordinates`) ensuring dynamically generated text does not obscure main focal points (like faces, detected via Ultralytics YOLO).
  
- **`exporter.py`**
  - Consolidates generated frames into `CBZ` (Comic Book Zip) and `PDF` files for user download.

- **`tuning_profiles.py`**
  - Defines specific visual parameters and inference step overrides base on user-selected styles (e.g., "mythic").

---

## 4. Frontend Architecture (Next.js 14 App Router)

Located in `frontend/`, this is a fully typed React application highly optimized for aesthetics, utilizing Framer Motion for cinematic storytelling.

### 4.1. Key Dependencies (`package.json`)
- **Framework:** `next` (14.2.35), `react` & `react-dom` (v18).
- **Styling:** `tailwindcss` (3.4.1), `tailwind-merge`, `clsx`.
- **Animation:** `framer-motion` (v12) for high-end cinematic, scrollytelling UX.
- **Icons & Utils:** `lucide-react`, `zod` (schema validation), `html2canvas` (client-side snapshotting).

### 4.2. Routing & Views (`src/app/`)
- **`/` (Landing Page):** A cinematic "scrollytelling" experience where a 240-frame image sequence dynamically unwinds/disassembles based on the user's scroll position.
- **`/login`:** Contains glassmorphism authentication with smooth login/signup state toggling.
- **`/studio`:** The core "Workspace" environment. Features a premium dark-mode, split-screen desktop layout, housing the voice-enabled AI generation workflow and style selection.
- **`/panels`:** Dedicated "My Panels" gallery page for exploring saved generated assets via a 3D-inspired canvas.
- **`layout.tsx` & `globals.css`:** Implements global aesthetic configs, deep dark themes, and standardizing font faces. `middleware.ts` handles auth route protection.

### 4.3. Components (`src/components/`)
- **`Navbar.tsx`:** Seamless integrated top navigation shell.
- **`StorySections.tsx`:** Houses the editorial narrative text that slides in synchronization with the scrollytelling canvas on the landing page.
- **`CanvasSequence.tsx`:** A highly optimized HTML5 Canvas element configured to efficiently draw image sequences linked to Framer Motion scroll values (`useScroll`, `useTransform`).
- **`studio/`:** Contains localized components for the generative studio interface (prompt inputs, style grid, console logs, loading states).

### 4.4. Library & State Management (`src/lib/`)
- **`auth-cookies.ts`:** JWT parsing and storing logic inside Next.js HTTP-only cookies.
- **`backend.ts`:** Helper for generating standard `fetch` wrappers pointing to the FastAPI backend.
- **`panels-store.ts`:** Centralized state management (potentially using Zustand or Context) handling the current layout, generated scripts, and in-progress panel images fetched from the server.

---

## 5. End-to-End Generative Workflow

1. **User Prompt Initiation:** The user navigates to `/studio` and enters a prompt like *"A robot climbs a tree in a futuristic jungle || retro sci-fi"*.
2. **Orchestration:** The frontend posts this via `backend.ts` to the FastAPI backend.
3. **Scripting:** `orchestrator.py` intercepts. It splits the prompt along the `||` delimiter. It determines an "Adventure Fable" or "Sci-Fi" genre, auto-calibrates 3-7 panels, creates distinct visual instructions per panel, and extracts brief dialogue.
4. **Style Resolution:** `image_worker.py` steps in. It appends the configured style suffixes based on UI selections.
5. **Image Inference Pipeline:**
   - If `FAST_FREE_MODE` is enabled, it bypasses GPU models entirely and procedurally draws retro characters (e.g., `_draw_robot`) using pure Python ImageDraw.
   - If utilizing API fallbacks, it fires concurrent asynchronous requests to Together AI or Pollinations AI.
   - If utilizing the local GPU, it executes the SDXL pipeline passing along StoryDiffusion references to maintain the robot's visual identity.
6. **Layout & Export:** The generated images are retrieved. `layout_engine.py` might overlay speech bubbles on the resulting images ensuring the `_find_bubble_coordinates` does not obscure the character. The user can finally export the asset as a `.pdf` or `.cbz` via `exporter.py`.

---

## 6. Design and Aesthetic Considerations
- **Glassmorphism:** Used heavily in the UI elements over dark, ambient backgrounds.
- **Cinematic Presentation:** Focuses on editorial pacing rather than standard SaaS dashboard metrics. The user is treated strictly to a "creator studio" vibe.
- **Responsive Animations:** Driven by Framer Motion, elements elegantly reveal themselves instead of flashing in to build perceived value and polish.
