<div align="center">
  <h1>🌟 FOLKLORE.AI</h1>
  <h3>Command the Narrative. From Insight to Impact.</h3>
  <p><i>A cinematic, AI-powered storytelling & comic panel generation platform.</i></p>
  <p>Built for the <strong>EnviroCast GEO: From Insight to Impact Hackathon</strong></p>
</div>

<br />

## 📖 Overview
Traditional impactful storytelling is an expensive and intricate process, often heavily gating educators, activists, nonprofits, and aspiring artists. **Folklore AI** bridges this systemic gap. 

By unifying a powerful modern web stack (Next.js 14) with robust AI Orchestration (FastAPI), we empower users to breathe life into their simple insights, transforming them into visually stunning, cinematic stories and panel-based comics in mere seconds. 

Amplify your voice, democratize art creation, and direct your own narrative without touching a pen.

---

## 🏆 Hackathon Highlights
- 🌍 **From Insight to Impact:** Designed with a hyper-focus on giving social-good organizations an accessible engine to communicate mission-driven narratives.
- 🧠 **Featherless AI Integration:** Our smart backend calls upon the **Featherless AI** inference platform to aggressively structure raw prompt blueprints into formatted, multi-panel narrative director outlines.
- 🛡️ **TruthInTech Compliant:** Transparency in the AI era is non-negotiable. All generation via our workspace integrates ethical watermarks and follows our strict [Transparency Manifesto (Ethics.md)](./Ethics.md).

---

## 🛠 Tech Stack

### Client Architecture (Frontend)
- **Framework:** Next.js 14 (App Router)
- **Styling:** Tailwind CSS & Framer Motion
- **Auth & Storage:** Supabase (PostgreSQL)

### AI & Engine (Backend)
- **Framework:** FastAPI (Python)
- **Core LLM Inference:** Featherless AI
- **Image Generation pipelines:** Pollinations, Together AI, SDXL, & Flux-1.1-PRO pipelines.

---

## 🚀 Quick Start (Local Run)

1. **Clone the Repository**
   ```bash
   git clone <my-repo-url>
   cd folklore-ai
   ```

2. **Environment Configuration**
   Copy the example environment securely. Ensure API variables are mapped correctly.
   ```bash
   cp .env.example .env
   ```

3. **Deploy Engine**
   For rapid spin-up, rely on Docker.
   ```bash
   docker-compose up -d --build
   ```

---

<div align="center">
  Made with ❤️ for the Hackathon 🚀
</div>