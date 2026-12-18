# Testing Guide

## Unit & Integration Test Suites

KAIROS uses Node's built-in test runner via `tsx`:

```bash
npm run test
# Runs: tsx --test src/utils/*.test.ts
```

### Coverage Areas (`34` passing tests via `npm run test`)
- `/src/utils/engine.test.ts` (`11` tests): Seeded deterministic PRNG & Monte Carlo, Cholesky positive-definite fallback & caveats, `normal`/`lognormal`/`uniform`/`triangular`/`discrete` distributions, FCF tax/working-capital/debt modeling, Global vs Local Tornado sensitivity, Bull/Base/Bear/Stress comparison matrix, circular/missing-ref dependency guards, and multi-variable + edge-weight propagation.
- `/src/utils/kairosCore.test.ts` (`7` tests): Decision lifecycle transitions, material post-approval change detection, multi-reviewer quorum & self-approval enforcement, RBAC matrix, zero-denominator-safe reality variance & chronological calibration trends, institutional lessons extraction, enriched 7-dimension scorecard, what-changed triggers, SHA-256 audit chain tampering detection, and prompt-injection neutralization.
- `/src/utils/phase2Intelligence.test.ts` (`6` tests): Multi-sheet XLSX/MD/CSV parsing & macro rejection, empty PDF detection, never auto-verifying AI claims, 6-factor confidence scoring, dependency cycles, 7-stage Agent Council pipeline, and HTTP upload/extract/council integration tests.
- `/src/utils/phase345Integration.test.ts` (`1` comprehensive end-to-end HTTP suite): Ratification queue + `409` material post-approval conflict & approval supersession, version diffing + re-simulation warning, portfolio comparison, evidence document lookup/deletion/RBAC, multi-variable dependency shocks + edge weights, execution `statusHistory` auditing, institutional lessons, expanded global search (including documents), graph entity/relationship expansion, and JSON `404` API handling.
- `/src/utils/securityRepairs.test.ts` (`9` unit & HTTP tests): Owner privilege escalation bounds, verified Firebase email invitation reconciliation, route permission enforcement, self-approval governance locks, and Firebase token revocation (`checkRevoked: true`).

## Typechecking & Build Verification

```bash
npm run lint   # tsc --noEmit
npm run build  # vite build
```
