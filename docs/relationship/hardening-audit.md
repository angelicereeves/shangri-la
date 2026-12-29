# Relationship backend hardening audit

## Executive summary

The Relationship backend on `hardening/relationship` has a transaction-backed authorization and mutation boundary, explicit resource/capability registration, fail-closed Journal exclusion, privacy-safe projections, bounded request parsing, idempotent collaborative receipts and isolated emulator configuration. Existing Relationship unit coverage and static checks are green. Growth collaborative mutation support was reviewed and remains intentionally disabled because production adapters do not yet exist; this is documented rather than enabled speculatively.

## Initial repository state

- Starting branch: `feature/relationship` at `3f7844d`.
- Starting synchronization: equal to `origin/feature/relationship`.
- Working tree: only the user-owned untracked `docs/goals/` and `emulator-data/` directories were present; both were preserved.
- Working branch created: `hardening/relationship`.
- No reset, force-push, merge, deployment or production Firebase operation was performed.

## Findings

### Critical / high

None confirmed in the reviewed implementation.

### Medium

- Growth definitions advertise collaborative capability policy, while production adapters intentionally remove collaborative mode. This is safe and fail-closed, but frontend capability discovery must use production registry behavior rather than the canonical policy constants. The contract documentation records the distinction.
- The full integration run depends on Firebase CLI access to its local configuration and isolated emulator ports. The first sandbox attempt was blocked before test startup by local config permissions and was retried with elevated execution.

### Low

- The installed Vite/Vitest warning about native config loading is informational and does not affect current results.
- Firebase metadata lookup may emit a network warning during emulator tests; the suite uses demo project IDs and loopback emulators.

## Verified privacy and authorization controls

- Journal is absent from `RELATIONSHIP_RESOURCE_MODULES`, has no resource adapter, and has dedicated privacy tests.
- Firestore client access is denied for relationship records, grants, connections, receipts, collaborative activity and notifications; canonical Growth writes are server-only.
- Collaborative operation selection is registry-controlled and capability-specific.
- Collaborative authorization checks actor, owner, connection, grant, resource identity, capability, grant revision, archive state and canonical summary inside the transaction.
- Response projections do not return private notes, internal metadata or raw persistence errors.

## Verification evidence

| Check | Result |
| --- | --- |
| Relationship unit suite | 69 files, 1,917 passed |
| TypeScript | `npm.cmd run typecheck` passed (`next typegen && tsc --noEmit`) |
| ESLint | `npm.cmd run lint` passed |
| Diff whitespace | `git diff --check` passed |
| Relationship emulator suite | Incomplete: emulator startup succeeded, but full and focused Vitest invocations produced no test progress or summary for more than ten minutes and were stopped cleanly |
| Production build | Passed: `npm.cmd run build` |

The expanded emulator suite was run with `npm.cmd run test:relationship:integration`, which starts only Auth and Firestore from `firebase.relationship-test.json` on `127.0.0.1:9199` and `127.0.0.1:8185`, and the runner refuses any other emulator host configuration. A direct invocation of the same guarded runner with the security and lifecycle files reproduced the no-progress behavior. No integration pass count is claimed.

## Rules, indexes and performance

Relationship server-owned collections are denied to direct clients. Journal has separate owner-only rules and no Relationship path. Relationship collection-group indexes cover invitation, sharing-grant and notification query patterns used by the server. Listing APIs use bounded limits, stable cursors, lookahead filtering and integrity-aware omission.

No performance change was made without a confirmed regression. No production rules or indexes were deployed.

## Files changed by this audit

- `docs/relationship/backend-contracts.md`
- `docs/relationship/hardening-audit.md`

## Outstanding limitations and product decisions

- Growth collaborative operations remain deferred until canonical Growth mutation services can be safely adapted and tested through the Relationship transaction contract.
- Resharing policy for malformed nested content versus a valid canonical parent summary requires product confirmation; current behavior remains fail-closed.
- Release readiness requires diagnosis and completion of the hanging emulator test invocation, followed by a green complete suite with exact counts and duration.

## Release recommendation

Do not declare release-ready: the production Next.js build, typecheck, lint and Relationship unit suite are green, but the essential isolated emulator verification is incomplete because the runner hangs before reporting test progress. Based on the current static and unit evidence, no confirmed critical or high-severity defect remains in the reviewed Relationship boundary.
