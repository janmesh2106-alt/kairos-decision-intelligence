# Security Architecture

- **Authentication**: Firebase ID tokens verified server-side on every protected endpoint via `firebase-admin` (`requireAuth`).
- **Multi-Tenant Workspace Isolation**: Every database query filters by `req.workspaceId` validated from the user's membership record. Cross-workspace IDs return `403 Forbidden`.
- **RBAC Enforcement**: `requirePermission(action)` checks the user's `WorkspaceRole` (`owner`, `admin`, `executive`, `analyst`, `researcher`, `reviewer`, `observer`) before mutating data or reading sensitive admin logs.
- **Secret Isolation**: `GEMINI_API_KEY` and Cloud SQL credentials exist strictly server-side (`process.env`). Never exposed in client bundles or UI inputs.
- **Upload & Prompt-Injection Defense**:
  - `multer` enforces a 10 MB memory limit and extension/MIME allowlist (`.pdf`, `.docx`, `.csv`, `.tsv`, `.txt`, `.md`, `.json`).
  - `sanitizeDocumentForPrompt` strips control characters and neutralizes common prompt-override patterns before sending untrusted document excerpts to Gemini.
  - Workspace-scoped document deletion (`DELETE /api/evidence/documents/:id`) requires elevated upload/delete permissions and records an immutable `DOCUMENT_DELETED` audit event.
- **Input Validation, Timeouts & Rate Limiting**: `zod` schemas validate payloads; sliding-window rate limiters protect all `/api/*` routes (`240 req/min`), AI orchestration (`20 req/min`), and uploads (`25 req/min`), alongside 120s request timeouts and structured JSON error handling.
- **Tamper-Evident Audit Chain**: Each `audit_events` row links `prev_hash` to `SHA-256` over `(workspaceId, userUid, action, entityType, entityId, metadata, prevHash, createdAt)`, verifiable at `GET /api/audit/verify`.
