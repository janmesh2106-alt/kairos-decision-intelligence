# KAIROS v1.0 System Architecture

## Layers

1. **Client SPA (`/src/`)**
   - `src/App.tsx`: Subscribes to Firebase `onAuthStateChanged` and cleanly branches between authenticated PostgreSQL workspace mode and isolated public Demo Sandbox mode (`/api/demo/overview`).
   - `src/services/api.ts`: Typed HTTP client injecting Firebase `Bearer` tokens and `x-workspace-id` tenant headers.
   - `src/components/views/*`: 11 operational modules sharing a unified active decision context.
   - `src/utils/reportExport.ts`: Client-side Board PDF (`jsPDF`), CSV, and JSON report generation.

2. **Server API (`/server.ts`)**
   - Express server mounting Vite middleware in development and static `/dist` bundle in production.
   - Middleware stack: `securityHeaders`, `express.json`, sliding-window rate limiters (`aiRateLimiter`, `uploadRateLimiter`), `requireAuth`, `resolveWorkspaceContext`, and `requirePermission`.

3. **Domain Engines (`/src/utils/`)**
   - `simulationEngine.ts`: Deterministic seeded Monte Carlo + Cholesky 3×3 correlation matrix + cashflow trajectory + tornado elasticity.
   - `dependencyEngine.ts`: Topological shock propagation + DFS cycle detection + Simulation scenario bridge.
   - `epistemic.ts`: Freshness evaluation, multi-factor confidence scoring, contradiction detection, zero-denominator reality variance metrics, and What-Changed alerts.
   - `lifecycle.ts`: Decision status state machine, version field diffing, and board approval quorum enforcement.
   - `scorecard.ts`: 7-dimension weighted decision readiness calculator.
   - `auditHash.ts`: SHA-256 tamper-evident hash chaining and sequence verification.
   - `documentParser.ts`: Multi-format file validator and text extractor (`unpdf` + `mammoth`).

4. **Database & Repository (`/src/db/`)**
   - `schema.ts`: 21 PostgreSQL tables managed via Drizzle ORM (`drizzle-kit push`).
   - `repository.ts`: Strict workspace-isolated queries, atomic workspace provisioning, and transactional hash-chained audit logging.
