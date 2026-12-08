# PGNest — PG Management System (Next.js + FastAPI + PostgreSQL)

Full-stack Paying Guest (PG) Owner Management application with tenant registration, room & bed allocation, KYC/ID proof uploads, and monthly rent & deposit tracking.

## Deployment & Architecture Precautions

- **Static-Export Ready Frontend (`frontend/`)**: Configured with `output: "export"` and `trailingSlash: true` in `next.config.ts`, plus a GitHub Pages workflow (`.github/workflows/deploy-pages.yml`). Dynamic tenant details use `/tenants/detail?id=<id>` so any newly registered tenant works in static builds.
- **Runtime API Endpoint Switching**: Click the **FastAPI Connected / Backend Offline** pill in the sidebar/top bar to change the FastAPI backend URL at runtime (`localStorage` override over `NEXT_PUBLIC_API_URL`).
- **PostgreSQL URL Normalization & Safe CORS**: `backend/app/config.py` normalizes `postgres://` and `postgresql://` URLs to `postgresql+psycopg://` for `psycopg` v3, initializes schema synchronously on startup without `lifespan` blocking, and configures `allow_credentials=False` automatically when `ALLOWED_ORIGINS=*`.
- **Cloud Ready**: Includes `render.yaml`, `backend/Dockerfile`, and root `docker-compose.yml` for PostgreSQL 16.

## 1. Start PostgreSQL

Using Docker:
```bash
docker compose up -d
```

Or set `DATABASE_URL` in `backend/.env` to your local or managed PostgreSQL instance:
```env
DATABASE_URL=postgresql+psycopg://pgowner:pgowner_pass@localhost:5432/pg_management
```

## 2. Start the FastAPI Backend

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- API Docs (Swagger UI): `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/api/health`

## 3. Start the Next.js Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. On first launch with an empty database, you can click **Load Demo Data** on the Overview dashboard or start by adding your first room.

## Verification Commands

```powershell
# Backend API tests
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend static production build & typecheck
cd frontend
npm run build
```
