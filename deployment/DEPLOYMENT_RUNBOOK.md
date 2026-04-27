# FOLKLORE.AI Deployment Runbook

## 1) Secrets Wiring
1. Copy values from deployment/secrets.template.env into your provider secrets manager.
2. For frontend server runtime (required), set BACKEND_BASE_URL to your backend URL.
3. For browser-safe usage (optional), set NEXT_PUBLIC_BACKEND_BASE_URL to the same value.
4. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
5. Set NEXT_PUBLIC_BACKEND_API_KEY only if you keep API-key auth enabled.
6. Never leave BACKEND_BASE_URL empty in production. If missing, studio generation will fail.

## 2) Backend Deploy (Container)
1. Build and push image from backend/Dockerfile.
2. Run with port 8000 exposed.
3. Configure health check path: /health.
4. Attach GPU runtime where available.

## 3) Frontend Deploy (Container)
1. Build and push image from frontend/Dockerfile.
2. Set runtime env BACKEND_BASE_URL.
3. Optionally set NEXT_PUBLIC_BACKEND_BASE_URL for direct browser references.
3. Expose port 3000.

## 3b) Frontend Deploy (Vercel)
1. Import the frontend project into Vercel.
2. Set Framework Preset to Next.js.
3. Set Root Directory to frontend.
4. Add env vars for Production and Preview:
   - BACKEND_BASE_URL=https://<your-backend-domain>
   - NEXT_PUBLIC_BACKEND_BASE_URL=https://<your-backend-domain>
   - NEXT_PUBLIC_SUPABASE_URL=<your-supabase-url>
   - NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
5. Redeploy after any env change.

## 4) Smoke + E2E
1. Verify backend health:
   curl <BACKEND_BASE_URL>/health
2. Verify frontend server can reach backend:
   - Open /studio and submit a prompt.
   - If you see "Backend request failed", check BACKEND_BASE_URL and backend public reachability.
2. Run e2e script:
   BASE_URL=<BACKEND_BASE_URL> USERNAME=folklore PASSWORD=folklore-dev python deployment/e2e_verify.py

## 5) Load Test
1. Install k6.
2. Run:
   k6 run deployment/loadtest/k6_storyboard.js -e BASE_URL=<BACKEND_BASE_URL> -e USERNAME=folklore -e PASSWORD=folklore-dev

## 6) Tuning Guidance
- style_profile: mythic | noir | manga | cinematic
- consistency_profile: standard | strict | ultra
- For consistency-critical chapters, use strict or ultra and pass reference_image_paths.
