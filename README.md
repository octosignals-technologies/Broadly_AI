# Broadly AI

**Create. Voice. Broadcast.** — Self-hosted, multi-tenant AI radio broadcasting & content production platform (**Malayalam + English**).

## Architecture & Stack
- **Frontend (Host / Vite Static `dist/`):** React + Vite + TypeScript + Tailwind CSS (component-based UI + direct-URL `/components` showcase, no public landing page).
- **Backend (Docker):** Python 3.12 + FastAPI + SQLAlchemy 2.0 (async) + Alembic + encrypted provider key storage (`ai_provider_configs`).
- **Database, Sessions & Queue (Docker):** PostgreSQL 16 (`user_sessions` for instant session revocation + `background_jobs` queue via `SELECT ... FOR UPDATE SKIP LOCKED`; Redis cleanly pluggable later).
- **Worker & Audio (Docker):** Async Python Worker + FFmpeg/ffprobe + zero-key neural TTS (`edge_tts`) & pluggable external providers (`Sarvam`, `Google Cloud TTS`, `Azure Speech`, `ElevenLabs`) writing to `media_data:/data/media` behind `StorageService`.

---

## Local Development Quick Start

### 1. Start Backend, Worker & PostgreSQL (Docker)
Run in **Git Bash**:
```bash
cp .env.example .env
docker compose up --build -d
```

### 2. Start Frontend (Vite Dev Server)
```bash
cd frontend
npm install
npm run dev
```

- **App / Sign In:** `http://localhost:5173`
- **UI Components Showcase:** `http://localhost:5173/components`
- **Backend Health:** `http://127.0.0.1:8000/api/v1/health`
- **Demo Accounts (when `SEED_DEMO_DATA=true`):**
  - Platform Superadmin: `admin@broadly.ai` / `BroadlyAdmin!2026`
  - Malayalam RJ: `rj.malayalam@broadly.ai` / `BroadlyRJ!2026`

---

## Production Self-Hosted Deployment Checklist

1. **Configure `.env` securely:**
   - `ENVIRONMENT=production` and `DEBUG=false` (disables Swagger/OpenAPI endpoints).
   - Generate a strong `SECRET_KEY` (32+ random characters, e.g., `openssl rand -hex 32`).
   - Set `COOKIE_SECURE=true` (when served behind HTTPS), `COOKIE_SAMESITE=lax`, and `CORS_ORIGINS=https://studio.yourdomain.com`.
   - Set `SEED_DEMO_DATA=false` after your initial admin bootstrap and rotate default demo passwords.
2. **Build Static Frontend Bundle:**
   ```bash
   cd frontend && npm ci && npm run build
   ```
   Serve `frontend/dist/` directly from your host Nginx / Caddy reverse proxy and proxy `/api/` to `http://127.0.0.1:8000`:
   ```nginx
   server {
       listen 443 ssl http2;
       server_name studio.yourdomain.com;

       root /var/www/broadly-ai/frontend/dist;
       index index.html;

       location /api/ {
           proxy_pass http://127.0.0.1:8000;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           client_max_body_size 25M;
       }

       location / {
           try_files $uri $uri/ /index.html;
       }
   }
   ```
3. **Database & Audio Media Backups:**
   ```bash
   # Backup PostgreSQL
   docker compose exec -T postgres pg_dump -U broadly broadly > broadly_backup_$(date +%F).sql

   # Backup generated audio media volume
   docker run --rm -v broadlyai_media_data:/data -v "$(pwd)":/backup alpine tar czf /backup/media_backup_$(date +%F).tar.gz -C /data .
   ```

---

## QA Verification Suite

```bash
docker compose up --build -d
docker compose ps
docker compose exec backend curl -fsS http://127.0.0.1:8000/api/v1/health
docker compose exec backend python -m pytest
docker compose exec backend ruff check .
cd frontend && npm run build
```
