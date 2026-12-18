# Database Schema (PostgreSQL + Drizzle ORM)

Defined in `/src/db/schema.ts` and deployed to Cloud SQL (`asia-southeast1`). All tenant tables are scoped by `workspace_id`.

## Tables (21 Total)

1. `organizations` — Top-level organization containers (`id`, `name`, `slug`, `created_at`).
2. `workspaces` — Isolated decision workspaces (`id`, `organization_id`, `name`, `description`, `is_demo`).
3. `users` — Authenticated Firebase user identities (`id`, `uid`, `email`, `display_name`).
4. `memberships` — Workspace RBAC bindings (`id`, `workspace_id`, `user_id`, `role`).
5. `decisions` — Core strategic decision records (`id`, `workspace_id`, `code`, `title`, `status`, `version`, `capital_allocation`, JSONB constraints/objectives/successCriteria).
6. `decision_versions` — Immutable snapshot history per version increment (`id`, `decision_id`, `version`, `snapshot`, `change_summary`, `author_email`).
7. `evidence_documents` — Uploaded binary metadata, SHA-256 `file_hash`, and extracted plain text.
8. `evidence_items` — Epistemic claims (`FACT`/`ASSUMPTION`/`HYPOTHESIS`/`RECOMMENDATION`), multi-factor `confidence_factors`, freshness metadata, and dependency links.
9. `evidence_contradictions` — Flagged metric/claim conflicts with `resolution_status` (`unresolved`, `qualified`, `resolved`) and resolution notes.
10. `graph_entities` — Living Intelligence Network nodes linked to workspace/decision.
11. `graph_relationships` — Typed directional edges (`influences`, `supports`, `contradicts`, `threatens`, etc.).
12. `council_runs` — 7-agent deliberation outputs, `verdict`, `consensus_score`, `disagreements`, `alternatives`, `model_used`, `source_mode`, `token_usage`.
13. `simulation_runs` — Reproducible quantitative runs storing `seed`, `iterations`, `distributions`, `correlations`, `params`, and full `output`.
14. `dependency_states` — Serialized workspace sensitivity variable network and impact log.
15. `execution_tasks` — 6-stage Kanban workstreams (`backlog`, `planned`, `in_progress`, `review`, `blocked`, `completed`), blockers, completion evidence, comments, and `status_history_json`.
16. `reality_metrics` — Post-decision forecast vs actuals, `absolute_error`, `variance_pct` (nullable when baseline = 0), `forecast_bias`, `reporting_period`, `source`, `verification_status`, and `root_cause_category`.
17. `approvals` — Board authorization records, `quorum_required`, multi-reviewer `votes` array, and cryptographic seals.
18. `notifications` — Workspace alert feed with read status.
19. `audit_events` — Append-only SHA-256 hash-chained log (`prev_hash`, `event_hash`).
20. `system_settings` — Workspace Gemini model routing (`active_model`), governance rules (`require_dual_approval`, `prevent_self_approval`), and `freshness_threshold_days`.
21. `model_config_history` — Audit log of workspace AI model changes.
