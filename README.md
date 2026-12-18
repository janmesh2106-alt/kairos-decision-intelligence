# KAIROS v1.0 — The Operating System for Strategic Decisions

KAIROS is a full-stack strategic decision intelligence platform connecting primary research ingestion, epistemic evidence verification, multi-agent deliberation, correlated Monte Carlo modeling, multi-reviewer governance approvals, execution workstreams, and reality calibration in a unified workspace.

## Core Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, jsPDF Board Report Export
- **Backend**: Node.js + Express (`server.ts`)
- **Database**: Cloud SQL PostgreSQL + Drizzle ORM (`21` normalized relational tables)
- **Authentication & RBAC**: Firebase Authentication (Google Sign-In + ID Token verification via `firebase-admin`) with 7 workspace roles (`owner`, `admin`, `executive`, `analyst`, `researcher`, `reviewer`, `observer`)
- **AI Orchestration**: Server-side `@google/genai` SDK (`gemini-4-hydrogen` default) with strict JSON schemas, prompt-injection sanitization, and explicit `sourceMode` labeling

## Key Capabilities

1. **Decision Architecture & Post-Approval Governance**: Enforces structured transitions (`draft` → `investigating` → `simulating` → `recommended` → `approved` → `in_execution` → `monitored` → `archived`), immutable `decision_versions` diffs with impacted-artifact flagging, portfolio side-by-side comparison, and `409` material post-approval edit confirmation that supersedes prior approvals.
2. **Epistemic Research Library**: Upload `.pdf` (`unpdf`), `.docx` (`mammoth`), `.xlsx` (`exceljs`), `.csv`, `.tsv`, `.txt`, `.md`, or `.json` files (10 MB cap), extract claims typed as `FACT`, `ASSUMPTION`, `HYPOTHESIS`, or `RECOMMENDATION`, evaluate freshness decay, compute 6-factor confidence scores, track claim dependency chains, and detect/resolve contradictions.
3. **7-Agent Council Deliberation**: Coordinates Strategist, Researcher, Financial Analyst, Skeptic (adversarial cross-review), Simulator, Risk Officer, and Arbiter with explicit verdicts, consensus scoring, preserved disagreements, token/cost telemetry, and fallback warnings.
4. **Correlated Monte Carlo Simulation Chamber**: Seeded Lehmer PRNG + Cholesky 3×3 correlation decomposition + `normal`/`lognormal`/`uniform`/`triangular`/`discrete` empirical distributions + full Free Cash Flow (tax, incremental working capital, debt financing/interest) + local & global variance Tornado sensitivity + Bull/Base/Bear/Stress comparison matrix + convergence diagnostics + model caveats.
5. **Topological Dependency Engine**: Circular dependency cycle & invalid-reference guard + multi-variable simultaneous shock propagation with configurable edge weights + node-by-node delta inspector + direct Scenario Bridge into Simulation Chamber.
6. **Execution Room, Reality Calibration & Audit Integrity**: 6-stage Kanban workstreams with prerequisite dependencies, completion evidence, draft-plan confirmation banner, and immutable `status_history_json` audit logs; zero-denominator-safe Reality Monitor with chronological accuracy SVG trends and Institutional Memory historical lessons; multi-reviewer approval queue + SHA-256 hash-chained `audit_events` verification (`/api/audit/verify`) + PDF/CSV/JSON executive packages (`jspdf`).
7. **Demo Sandbox Isolation**: Unauthenticated visitors explore an isolated read-only `/api/demo/overview` dataset without polluting persistent tenant PostgreSQL tables.

## Local Development

```bash
npm install
npm run test
npm run lint
npm run dev
```

See `/docs/` for detailed architecture, database schema, API endpoints, security model, testing guide, and deployment instructions.
