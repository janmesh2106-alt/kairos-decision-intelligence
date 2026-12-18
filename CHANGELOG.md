# Changelog

## [1.1.0] - 2026-12-14

### Added & Hardened (Phases 2–6)
- **Quantitative FCF & Sensitivity Engine**: Added corporate tax rate (`taxRatePct`), incremental working capital (`workingCapitalPct`), debt financing & interest (`debtFinancing`, `debtInterestRatePct`), `discrete` empirical distributions (`DEFAULT_DISCRETE_BUCKETS`), Local vs Global Variance-Contribution Tornado sensitivity, 4-scenario side-by-side comparison matrix (`Bull`/`Base`/`Bear`/`Stress`), and explicit Cholesky/stationarity `modelCaveats`.
- **Multi-Variable Dependency Engine**: Added simultaneous multi-shock propagation (`propagateMultiVariableChanges`), per-edge attenuation/amplification `edgeWeights`, invalid reference & cycle detection guards, and interactive Node & Edge inspector.
- **Lifecycle Versioning, Approvals & Scorecard**: Added HTTP `409` confirmation and automatic approval supersession on material post-approval decision edits, `POST /api/approvals/request`, impacted-artifact tracking in `decision_versions`, enriched 7-dimension scorecard rationales (`supportingObservations`, `missingInformation`, `unresolvedRisks`, `requiresHumanReview`), and decision-specific portfolio comparison metrics.
- **Execution Room & Reality Institutional Memory**: Added `execution_tasks.status_history_json` column (synced in Cloud SQL), prerequisite dependency linking, completion evidence, draft-plan warning gate, chronological SVG forecast accuracy trend chart, and `GET /api/reality/lessons` surfacing similar historical decision biases and lessons.
- **Audit, Search & Export Polish**: Expanded `GET /api/search` and Command Palette across documents, council runs, simulation runs, and reality metrics; added `GET /api/evidence/documents/:id` and `DELETE /api/evidence/documents/:id`, topological integrity HUD + relationship filtering + node/link expansion (`POST /api/graph/entities`, `POST /api/graph/relationships`) in Intelligence Network, full Board PDF/CSV/JSON report exports in Decision Archive, live System Health telemetry in Settings, `render.yaml` deployment blueprint, baseline `/api` rate limiting + structured error middleware, and `financialImplication` / `reSimulationRecommended` alerts in Command Centre.

## [1.0.0] - 2026-12-14

### Added
- **Cloud SQL PostgreSQL + Drizzle ORM Persistence**: Replaced volatile in-memory storage with 21 PostgreSQL tables covering multi-tenant organizations, workspaces, decisions, immutable decision versions, documents, claims, contradictions, knowledge graph, council runs, simulations, dependencies, tasks, reality metrics, governance approvals, notifications, settings, model history, and hash-chained audit events.
- **Firebase Auth & 7-Role RBAC**: Server-verified Firebase ID tokens (`firebase-admin`) mapped cleanly to workspace memberships (`owner`, `admin`, `executive`, `analyst`, `researcher`, `reviewer`, `observer`).
- **Multi-Format Document Ingestion**: Added `multer` multipart upload endpoint (`POST /api/evidence/upload`) parsing `.pdf` (`unpdf`), `.docx` (`mammoth`), `.xlsx` (`exceljs`), `.csv`, `.tsv`, `.txt`, `.md`, and `.json` with SHA-256 deduplication and prompt-injection neutralization.
- **Gemini 4 Multi-Agent Orchestrator**: Upgraded server-side `@google/genai` integration to `gemini-4-hydrogen` (default) with `responseSchema` enforcement, retry logic, and honest `sourceMode` labeling (`gemini` vs `partial_fallback` vs `deterministic_fallback` vs `demo_sandbox`).
- **Governance, Scorecard & Exports**: Added 7-dimension Decision Intelligence Scorecard, What-Changed alerts, Portfolio Comparison, Multi-Reviewer Approval Quorum, 6-stage Execution Room, zero-denominator-safe Reality Calibration, SHA-256 audit chain verification, and Board PDF/CSV/JSON exports (`jspdf`).
