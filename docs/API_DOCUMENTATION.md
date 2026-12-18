# KAIROS v1.0 REST API Documentation

All private endpoints require `Authorization: Bearer <Firebase_ID_Token>` and resolve the active tenant via `x-workspace-id`.

## Public Routes
- `GET /api/health` — Returns service status, PostgreSQL connectivity (`SELECT 1`), and Gemini configuration status.
- `GET /api/templates` — Strategic decision templates.
- `GET /api/agents/profiles` — 7-agent council profiles.
- `GET /api/demo/overview` — Isolated read-only Demo Sandbox dataset.

## Workspace & RBAC
- `GET /api/workspace` — Resolves/provisions user + workspace context and returns permissions & settings.
- `POST /api/workspaces` — Creates a new workspace (`owner` assigned to creator).
- `GET /api/workspaces/members` — Lists workspace members and roles.
- `POST /api/workspaces/members` — Invites member by email (`workspace:manage`).
- `PATCH /api/workspaces/members/:membershipId` — Updates RBAC role (`workspace:manage`).

## Decisions, Lifecycle & Intelligence
- `GET /api/decisions`, `GET /api/decisions/:id`, `POST /api/decisions`, `DELETE /api/decisions/:id`
- `PUT /api/decisions/:id` — Updates decision and appends immutable version; returns HTTP `409` (`requiresConfirmation: true`) on material post-approval revisions unless `confirmMaterialEdit: true` is supplied (superseding prior approvals).
- `GET /api/decisions/:id/versions` — Immutable snapshot history with field-level diffs, impacted downstream artifacts, and `reSimulationRecommended`.
- `GET /api/decisions/:id/scorecard` — 7-dimension weighted readiness scorecard with supporting observations, missing information, and review flags.
- `GET /api/decisions/:id/what-changed` — Unresolved conflicts, stale claims, dependency shocks, financial implications, and reality variance alerts.
- `POST /api/decisions/compare` — Side-by-side comparison of 2–4 decisions including NPV/P10/P90 quantiles, hard constraints, open blockers, and trade-offs.

## Evidence, Documents & Contradictions
- `GET /api/evidence`, `GET /api/evidence/documents`, `GET /api/evidence/documents/:id`, `DELETE /api/evidence/documents/:id`, `GET /api/evidence/dependencies`, `POST /api/evidence`
- `PATCH /api/evidence/:id/verify` — Updates verification status (`verified`, `provisional`, `disputed`, `unverified`).
- `PATCH /api/evidence/:id/dependencies` — Links prerequisite evidence claims and recalculates confidence factors.
- `POST /api/evidence/upload` — Multipart upload (`.pdf`, `.docx`, `.xlsx`, `.csv`, `.tsv`, `.txt`, `.md`, `.json`, max 10 MB) + optional AI extraction.
- `POST /api/evidence/extract` — AI epistemic claim extraction from text (rate-limited).
- `GET /api/contradictions`, `POST /api/contradictions/scan`, `PATCH /api/contradictions/:id/resolve`

## Intelligence Network, Council, Simulation & Dependencies
- `GET /api/graph`, `POST /api/graph/entities`, `POST /api/graph/relationships`
- `GET /api/council/runs/:decisionId`, `POST /api/council/execute`
- `GET /api/simulation/runs`, `POST /api/simulation/calculate`
- `GET /api/dependencies`, `POST /api/dependencies/propagate` (supports `changes` map + `edgeWeights`), `POST /api/dependencies/reset`

## Execution, Reality, Approvals, Audit & Search
- `GET /api/execution/:decisionId`, `POST /api/execution`, `POST /api/execution/generate-from-council`, `PUT /api/execution/:id` (persists `statusHistory` audit trail + `completionEvidence`)
- `GET /api/reality/lessons`, `GET /api/reality/:decisionId`, `GET /api/reality/:decisionId/calibration`, `POST /api/reality`
- `GET /api/approvals/:decisionId`, `POST /api/approvals/request`, `POST /api/approvals`
- `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`
- `GET /api/audit`, `GET /api/audit/verify`
- `GET /api/settings`, `PUT /api/settings`, `GET /api/settings/model-history`
- `GET /api/search?q=...` — Searches decisions, evidence claims, uploaded research documents, execution tasks, graph entities, council runs, simulation runs, and reality observations.
