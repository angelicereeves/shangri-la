# Relationship backend hardening audit

## Executive summary

The Relationship backend on `hardening/relationship` has a transaction-backed authorization and mutation boundary, explicit resource/capability registration, fail-closed Journal exclusion, privacy-safe projections, bounded request parsing, idempotent collaborative receipts and isolated emulator configuration. Shared/collaborative grant writes now validate complete shareable content before changing permissions, while associated grants retain summary-only validation. Growth collaborative mutation support remains intentionally disabled because the required canonical transaction adapters and payload contracts do not yet exist; this exact limitation is documented rather than enabled speculatively.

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
- Growth capability constants advertise policy for seven resource types, but no production collaborative adapters are registered. This remains a confirmed completeness gap, not a security defect; production continues to fail closed.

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
| Relationship emulator suite | Partial: filtered security run passed 15 tests in 5.07s; full/larger unfiltered runs remain incomplete after no progress for more than ten minutes |
| Complete `npm.cmd test` | Incomplete: no progress or summary after several minutes; stopped cleanly, no pass count claimed |
| Production build | Passed: `npm.cmd run build` |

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

- Growth collaborative operations remain disabled until canonical Growth mutation services can be safely adapted and tested through the Relationship transaction contract. The exact unresolved work is payload translation, transaction-context reuse, Growth operation receipt identity, version propagation, and module-specific aggregate/history guarantees for each of the seven resource types.
- Release readiness requires diagnosis and completion of the hanging emulator test invocation, followed by a green complete suite with exact counts and duration.

## Release recommendation

Do not declare release-ready: the production Next.js build, typecheck, lint and focused Relationship tests are green, and the filtered emulator security run is green, but complete unit and Relationship emulator verification remain incomplete because broad invocations make no progress before reporting a summary. No confirmed critical/high defect remains after the sharing validation and runner hardening corrections; Growth collaborative completeness remains an explicit release limitation.
