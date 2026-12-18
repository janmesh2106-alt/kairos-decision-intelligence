# Deployment, Migrations, Backups & Operations

## Environment Separation (`development` vs `production`)

- **Development** (`NODE_ENV=development` or unset): `server.ts` mounts Vite middleware on port `3000` (`npm run dev`).
- **Production** (`NODE_ENV=production`): Build the Vite frontend first (`npm run build` → `/dist`) and start `server.ts`, which serves static assets from `/dist`, protects `/api/*` with rate limiting and JSON 404/error handlers, and falls back non-API routes to `dist/index.html`.

## Environment Variables

Configure via platform secrets / `.env` (never commit real secrets; see `.env.example`):
- `GEMINI_API_KEY` — Server-side Gemini API key (`@google/genai`)
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — Cloud SQL / PostgreSQL connection parameters
- `APP_URL` — Public application origin URL
- `PORT` — HTTP server port (default `3000`)

## Render Deployment

A ready-to-use `render.yaml` blueprint is included at the repository root:
- **Build Command**: `npm install && npm run build`
- **Start Command**: `NODE_ENV=production npm start`
- **Health Check Path**: `/api/health` (returns HTTP `200` with `dbHealthy: true` when `SELECT 1` succeeds, or `503` when degraded)
- **TypeScript Check**: Run `npm run lint` (`tsc --noEmit`) and `npm run test` prior to release.

## Database Migrations & Seed Separation

- Schema definitions live in `/src/db/schema.ts` and `/src/db/drizzle.config.ts`.
- Apply schema changes cleanly to an empty or existing PostgreSQL database with:
  ```bash
  npx drizzle-kit push --config=src/db/drizzle.config.ts
  ```
- **Demo Sandbox Isolation**: Public demo data (`buildDemoSandboxBundle()` in `/src/db/seed.ts`) is served strictly in-memory via `GET /api/demo/overview` and never seeds or contaminates tenant PostgreSQL tables. Authenticated tenant workspaces initialize cleanly via transactional onboarding (`getOrCreateUserAndWorkspaces`).

## Backup & Recovery Procedures

1. **Logical Backups (`pg_dump`)**:
   ```bash
   pg_dump --format=custom --no-owner --host="$SQL_HOST" --username="$SQL_USER" "$SQL_DB_NAME" > kairos_backup_$(date +%Y%m%d_%H%M%S).dump
   ```
   Cloud SQL automated daily backups and point-in-time recovery (PITR) should remain enabled for production instances.
2. **Disaster Recovery (`pg_restore`)**:
   ```bash
   pg_restore --clean --if-exists --no-owner --host="$SQL_HOST" --username="$SQL_USER" --dbname="$SQL_DB_NAME" kairos_backup.dump
   ```
3. **Post-Restore Integrity Verification**:
   - Call `GET /api/health` to verify HTTP `200` and `dbHealthy: true`.
   - Authenticate as a workspace owner/admin and run `GET /api/audit/verify` (or click **Verify SHA-256 Chain** in Settings) to confirm cryptographic hash-chain continuity across `audit_events`.

## Graceful Startup & Shutdown

- `server.ts` handles `SIGTERM` and `SIGINT`, closing the HTTP server and draining the PostgreSQL `pg.Pool` cleanly within a 5-second grace period.
