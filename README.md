# 🛒 Smart Grocery List & Inventory Manager

Full-stack PWA: pantry inventory with per-lot expiry, smart restock suggestions, recipe → missing-ingredients list,
receipt/barcode import (FastAPI stub), shared household list, daily BullMQ digest, offline cache.

## Run (Docker — easiest)
```bash
docker compose up --build
# open http://localhost:3000   (register → you get a household + list automatically)
```

## Run (without Docker)
```bash
# 1) Postgres running locally, then:
cd apps/api && npm install
export DATABASE_URL=postgresql://postgres:postgres@localhost:5432/grocery
npx prisma db push && npm run dev          # API :3001  (jobs auto-disabled without REDIS_HOST)
# 2) ingest stub
cd apps/ingest && pip install -r requirements.txt && uvicorn app:app --port 8000
# 3) web
cd apps/web && npm install && npm run dev  # http://localhost:3000
```

## Try this demo flow
1. Register two accounts (A and B). Log in as A → Pantry → "Upload receipt" (any image) → imports Milk, Tomato, Parle-G (stub).
2. Pantry: add "Rice", qty 1 → click **Use 1** → stock hits 0 → List tab → **✨ Suggest** adds Rice (low-stock).
3. Recipes: save a recipe → **Add missing to list** (only adds what you don't already have).
4. A invites B's email (footer) → both see the same list (auto-refresh every 8s).
5. Turn off network → list still shows (offline cache). Install via browser "Add to Home Screen".

## API map
`/auth/register|login` · `/households/me|invite|notifications` · `/inventory/overview|lots|consume` · `/list/current|add|suggest|recipe/:id|entry/:id/check` · `/recipes` · `/prices/item/:id/history` · `/import/receipt|barcode/:code`

## Next upgrades (good for LinkedIn posts)
Real OCR (Tesseract/PaddleOCR) in `apps/ingest` · Open Food Facts barcode lookup · consumption-rate prediction · Jest/Supertest + Playwright tests · rate limiting (`@nestjs/throttler`) · WebSocket sync instead of polling.
