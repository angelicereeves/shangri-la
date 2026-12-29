# Relationship backend hardening audit

## Executive summary

The Relationship backend on `hardening/relationship` has a transaction-backed authorization and mutation boundary, explicit resource/capability registration, fail-closed Journal exclusion, privacy-safe projections, bounded request parsing, idempotent collaborative receipts and isolated emulator configuration. Shared/collaborative grant writes validate complete shareable content before changing permissions, while associated grants retain summary-only validation. Growth collaboration is implemented through restricted canonical transaction adapters for the five simple resources, Learning items and Development Paths.

## Initial repository state

- Starting branch: `feature/relationship` at `3f7844d`.
- Starting synchronization: equal to `origin/feature/relationship`.
- Working tree: only the user-owned untracked `docs/goals/` and `emulator-data/` directories were present; both were preserved.
- Working branch created: `hardening/relationship`.
- No reset, force-push, merge, deployment or production Firebase operation was performed.

## Findings

### High

- Corrected in this audit: Learning child collaborative mutations did not bind supplied child/parent identifiers to the Learning resource in the grant. A collaborator with access to Learning A could target Learning B owned by the same owner. The adapter now rejects mismatched parents before canonical execution, with a regression test.

### Medium

- Growth canonical definitions advertise intended collaboration policy. Production registration enables only the verified capability subsets listed in the operation inventory, including Learning and Development Path. Frontend capability discovery must use production registry behavior.
- The full integration run depends on Firebase CLI access to its local configuration and isolated emulator ports. The first sandbox attempt was blocked before test startup by local config permissions and was retried with elevated execution.
- Growth collaboration is registered for the approved configuration capabilities on all seven resources, plus Learning progress/unit operations and Development Path step operations. Unsupported lifecycle, private-field, dependency, association and direct aggregate/history mutations continue to fail closed.
- Corrected in this audit: Development Path child creation accepted `order`, although canonical Path creation assigns append order and rejects that field. The collaborative payload now matches the canonical service and the registry test rejects the obsolete field.
- Phase-1 review confirms the 340-test simple-configuration suite exercises populated protected fields, atomic receipts, notification/activity side effects, rejected mutation recovery and concurrent owner/collaborator mutation for all four newly enabled resource types. The broader Relationship lifecycle suite also contains Growth archive/restore, revocation and disconnected-listing coverage across the production Growth fixture matrix; a dedicated reconnect-after-revocation scenario remains covered by the existing generic lifecycle tests rather than duplicated here.

- Confirmed defect corrected: shared/collaborative grant creation, modification and explicit reshare previously validated only the canonical parent summary. They now perform read-only full shareable-content validation before permission writes. Associated-only grants retain summary-only validation.
- Confirmed hardening gap corrected: the integration runner previously forwarded arbitrary Vitest arguments. It now allows only Relationship integration file paths and `-t`/`--testNamePattern` filters, including inline forms for Windows quoting, and rejects configuration/root/worker overrides.

### Low

- The installed Vite/Vitest warning about native config loading is informational and does not affect current results.
- Firebase metadata lookup may emit a network warning during emulator tests; the suite uses demo project IDs and loopback emulators.
- A filtered emulator run using the hardened runner passed 15 Journal security tests in 5.07s and shut down both emulators cleanly. The broad unfiltered run remains incomplete; no port conflict or isolation bypass was observed. Windows Firebase command quoting can split filters containing spaces, so the runner now accepts `-t=pattern`/`--testNamePattern=pattern` forms.

## Verified privacy and authorization controls

- Journal is absent from `RELATIONSHIP_RESOURCE_MODULES`, has no resource adapter, and has dedicated privacy tests.
- Firestore client access is denied for relationship records, grants, connections, receipts, collaborative activity and notifications; canonical Growth writes are server-only.
- Collaborative operation selection is registry-controlled and capability-specific.
- Collaborative authorization checks actor, owner, connection, grant, resource identity, capability, grant revision, archive state and canonical summary inside the transaction.
- Response projections do not return private notes, internal metadata or raw persistence errors.
- Shared and collaborative grant create/update/reshare paths call the read-only `readSharedContent` validator; nested Learning and Path corruption therefore cannot activate new shared-content permissions. Revocation, disconnection and outgoing grant reads do not depend on canonical content.

## Verification evidence

| Check | Result |
| --- | --- |
| Relationship unit suite | Baseline: 69 files, 1,917 passed |
| Follow-up targeted unit selection | 11 files, 509 passed; focused fix/runner selection: 2 files, 11 passed |
| TypeScript | `npm.cmd run typecheck` passed (`next typegen && tsc --noEmit`) |
| ESLint | `npm.cmd run lint` passed |
| Diff whitespace | `git diff --check` passed |
| Dedicated Learning/Path emulator suite | 15 passed; all 10 registered operations directly executed through production registries |
| Combined Growth emulator suites | 3 files, 449 passed in 432.77s (Learning/Path, simple configuration, Growth atomicity) |
| Complete `npm.cmd test -- --reporter=dot` | 584 files passed, 32 skipped; 2 unrelated emulator snapshot tests timed out at the default 5s limit (`promoteSnapshot.failures.test.mjs`, `promoteSnapshot.test.mjs`) |
| Production build | Blocked on final rerun: `next/font` could not fetch Manrope, Outfit or Playfair Display from Google Fonts; prior build had passed before this phase |

The expanded emulator suite was run with `npm.cmd run test:relationship:integration`, which starts only Auth and Firestore from `firebase.relationship-test.json` on `127.0.0.1:9199` and `127.0.0.1:8185`, and the runner refuses any other emulator host configuration. A direct invocation of the same guarded runner with the security and lifecycle files reproduced the no-progress behavior. No integration pass count is claimed.

## Rules, indexes and performance

Relationship server-owned collections are denied to direct clients. Journal has separate owner-only rules and no Relationship path. Relationship collection-group indexes cover invitation, sharing-grant and notification query patterns used by the server. Listing APIs use bounded limits, stable cursors, lookahead filtering and integrity-aware omission.

No performance change was made without a confirmed regression. No production rules or indexes were deployed.

## Files changed by this follow-up

- `docs/relationship/backend-contracts.md`
- `docs/relationship/hardening-audit.md`
- `scripts/relationship-integration-args.mjs`
- `scripts/relationship-integration-args.test.mjs`
- `scripts/test-relationship-integration.mjs`
- `src/features/relationship/server/sharing/sharingGrantContext.ts`
- `src/features/relationship/server/sharing/sharingGrantContext.test.ts`

## Outstanding limitations and product decisions

- Learning and Development Path collaboration now uses explicit product-selected canonical subsets. Adapter scopes are restricted to title/description, approved progress/status, and child create/edit/order operations; direct lifecycle, private-field, dependency, association and aggregate/history writes remain unavailable.
- Direct Learning and Development Path mutation coverage is now complete for all registered operations, including representative rollback/recovery, idempotent replay, capability rejection, protected-field rejection and concurrency cases. Broader full-repository unit and module regression commands remain available for final local verification.
- Release readiness requires the complete regression suites with exact counts and duration.

## Release recommendation

Ready for frontend integration with documented nonblocking limitations. Direct emulator-backed coverage for all enabled Learning and Development Path operations is now complete. The production build remains subject to the known external Google Fonts network restriction; the full unit suite remains a separate long-running local verification command.


## Growth Skill collaboration hardening

### Implemented controls

- Strict versioned configuration payload allowing only title and description.
- Canonical Growth mutation service reuse.
- Restricted transaction reads and writes.
- Independent candidate and protected-field integrity validation.
- Deterministic Growth operation receipt identity.
- Atomic canonical persistence, Growth receipts, Relationship receipts, activity and owner notifications.
- No-op and idempotent replay handling.
- Concurrent mutation and owner-update conflict handling.
- Authorization lifecycle and persistence collision protection.
- Explicit production capability and operation registration.

### Verification

- Production Growth lifecycle integration: 459 passed, 204 skipped, zero failures.
- Skill atomicity fixtures use the production resource and operation registries.
- Production atomicity coverage includes rollback, recovery, concurrency, receipt integrity, notification integrity, activity integrity and authorization lifecycle.
- All seven Growth resource types now expose their approved and verified collaborative capability subsets.

### Release status

Skill configuration collaboration and the remaining approved Growth adapters are implemented and integration-tested. Production release remains pending final verification and frontend implementation.


## Final local Relationship integration verification

- Command: `npm run test:relationship:integration`
- Test files: 11 passed out of 11.
- Tests: 1,278 passed out of 1,278.
- Failures: 0.
- Duration: 1,588.05 seconds.
- Exit code: 0.
- Isolated Firebase emulators shut down successfully.

The previously outstanding full Relationship integration regression is now complete.
