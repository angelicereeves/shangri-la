# Growth backend hardening register

Review date 2026-12-17 | Branch `feature/growth`

## Scope and findings

The review covers the implemented organization, skill, learning, practice, path, personal and Career operations. Collection names reserved for future work do not imply API or client access. The classifications below describe the initial audit. The last column records the outcome of this batch. File references are relative to `src/features/growth` unless stated otherwise.

| ID | Audit classification | Resolution and evidence |
| --- | --- | --- |
| GROWTH-H001 | Already satisfied | `server/organization/transactionRunner.ts` allocates the ID and timestamp before the transaction and prepares independent request data per attempt. Its unit suite covers fresh receipt reads, a concurrent winner, aborted attempts and commit rejection. The createDomain and createCategory emulator suites exercise identifier collisions, staged-write rollback, concurrent creation and recovery. |
| GROWTH-H002 | Requires corrective implementation | Fixed in `server/organization/nameReservationLoader.ts` and the acquisition, release and transfer primitives. A second staged write to the same canonical reservation ID in one loading context fails before writes. `nameReservationMutationProvenance.test.ts` exercises repeated writes, overlapping transfer endpoints, independent loads and disjoint keys. |
| GROWTH-H003 | Already satisfied | `nameReservationLoader.ts` freezes loaded data and binds object identity, context, owner, database, transaction and reference ID/path. The loader, provenance and mutation provenance tests cover fabricated, copied, mutated and stale results. `nameReservationEmulator.integration.test.ts` exercises stale versus fresh retry reads. |
| GROWTH-H004 | Already satisfied | `nameReservationHolder.ts` resolves domain, category and subcategory hierarchies or a tag before deriving and validating the stored scope and name. The four update handler emulator suites and the create and movement suites cover occupied destinations, archived holders, malformed or missing holders, foreign ownership and hierarchy failures. These integrated tests supersede a separate mock-free holder matrix. |
| GROWTH-H005 | Already satisfied | Reviewed all 21 organization handlers. Existing targets come from `documentLoader.ts` through the hierarchy or tag loader with owner, ID, version and lifecycle checks. Handlers pass the stored source and candidate separately through the same attempt context. Creation has no stored source. No additional read or entity branding was added. |
| GROWTH-H006 | Already satisfied | Creation handlers use `prepareGrowthReservationAcquisition`. Existing-target handlers use `prepareGrowthReservationTransition`, including unchanged identities. Only creation and update execution invoke acquisition and transfer in production. Movement delegates to update execution. No handler calls release. Preparation, creationExecution, updateExecution and movementExecution tests exercise these boundaries. |
| GROWTH-H007 | Already satisfied | `hierarchyResolution.ts`, `hierarchyAvailability.ts` and `parentValidation.ts` distinguish own archive state from ancestor availability. Creation, editing, movement, reorder and restoration enforce active parents. Lifecycle handler and association tests preserve descendant metadata and existing historical references. |
| GROWTH-H008 | Already satisfied | `nameReservationPreparation.ts` verifies ownership before reusing a matching identity. Archive, restore, reorder, capitalization-only changes and unrelated edits retain the key. Lifecycle, reorder, update and movement emulator suites check preservation and rollback. Receipt replay returns before handler execution. |
| GROWTH-H009 | Already satisfied | Existing moveCategory, moveSubcategory, lifecycle and reorder handlers and emulator suites define the policies below. No policy change or open lifecycle decision was needed. |
| GROWTH-H010 | Requires additional verification | Verified in `client/growthSecurity.emulator.integration.test.ts`. Check the explicit deny clauses in the same rules source loaded by `testing/clientEmulatorHarness.ts`. With seeded keys and receipts, owner, other authenticated and anonymous clients fail get, list, create, update, replace and delete. Admin reads confirm original content. This verifies local rules only. |
| GROWTH-H011 | Requires corrective implementation | Cleaned up all 48 Growth warnings, including both named persistence tests. The schema-removal cases still remove protected fields. Typed mock signatures retain call arguments. Removed unused path fixtures and helper functions. |
| GROWTH-H012 | Nonblocking deferred improvement | Vitest reports that the future native Vite loader does not support ESM syntax in the current CommonJS configuration context. The installed runner loads `vitest.config.ts` today. Evaluate a project-wide `.mts` migration with the next tooling upgrade. No package or runner configuration changed. |

## Additional defects corrected

- A structurally valid result could name a different target. `shared/mutationTarget.ts` checks request entity, step parent and timer IDs on fresh execution and replay in the shared entity and skill executors. The browser checks the serialized request sent before asynchronous authentication. The organization runner already verifies its own request and result. Tests in `server/executeEntityMutation.test.ts` and `client/mutationService.test.ts` cover wrong targets, altered receipt results and caller mutation during transport. The identifier allocator now receives an isolated request copy.
- Skill history previously accepted an empty correction or a lifecycle revision that changed assessment content. `client/skillSnapshot.ts` now enforces the same distinction as `server/skills/assessmentMutations.ts` and checks the initial revision timestamp against the current record's creation time when the record is supplied. `client/skillSnapshot.test.ts` covers the invalid transitions and a meaningful correction.
- `src/app/api/growth/mutations/route.test.ts` enumerates all seven request registries and verifies selection of the operation-specific validator and a client result schema. The probe deliberately stops at validation. Valid requests, transaction execution, replay and failure behavior are covered by the feature suites. Counts are 21 organization, 8 skill, 11 learning, 9 practice, 12 path, 8 personal and 13 Career, totaling 82.

## Decisions and boundaries

- Individually archived entities cannot move. Active entities under archived ancestors cannot move out or be reordered. Destinations must be available. A same-parent move verifies source availability, version and ownership and returns unchanged. An active child can be archived under an archived ancestor. Restoration requires available ancestors. Archiving does not cascade or release names.
- A valid occupied name is a conflict even when the holder is unavailable. Invalid holder data is an integrity failure. Reservation consumption is scoped to the fresh context constructed by each attempt. A no-op stages no reservation write. The internal preparation boundary depends on trusted handlers following that context contract.
- Organization timestamps remain stable across retries. The skill and shared entity executors obtain a fresh trusted time for each executing attempt and preserve generated IDs. A replay returns the original receipt result. Timer completion returns a new session ID and discard returns the deleted timer's last version. These operations do not share a universal version-increment rule.
- Owner-readable history and immutable revisions remain server-written. Practice and Career detail reads bracket the revision query with current-record reads. Skill revision retrieval can check a supplied current assessment. Independent workspace reads do not guarantee a transactionally consistent view. Callers must cancel reads on account changes.
- Operation receipts and unique keys stay server-only. Explicit denial is checked separately because a catch-all deny can produce the same runtime result. The emulator harness loads local rules into a demo project and removes only its own generated users. No saved emulator snapshot is imported, reset or exported.

## Verification

The runs overlap. Counts are per invocation and should not be added.

| Check | Result |
| --- | --- |
| Growth server and API | 120 files, 85,105 passed, zero skipped. Ran `npm test` on `src/features/growth/server` and `src/app/api/growth` with `GROWTH_EMULATOR_TESTS=1` and `GROWTH_API_EMULATOR_TESTS=1` under Firebase CLI `emulators:exec` for demo-shangri-la (Auth 9099, Firestore 8085). No import or export. |
| Transaction regression after target validation | 239 passed in seven emulator suites covering the shared executor, skills, learning, practice, paths, personal and Career. |
| Growth client | 1,371 passed in 19 files with `GROWTH_CLIENT_EMULATOR_TESTS=1` and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8185`, using the separate demo-shangri-la-growth-client harness. |
| Focused checks | 430 passed across the harness, dispatch, mutation transport, executor and reservation provenance suites. Final security and skill read/snapshot run passed 56 tests including the additional organization and skill security checks. |
| Full project | `npm test -- --maxWorkers=2 --testTimeout=30000 --hookTimeout=30000` ran 455 files. 167,202 passed, 438 failed, 2,732 skipped. All failures were in 25 emulator tooling files. Sandbox restrictions blocked Windows realpath checks on temporary fixture ancestors. Rerunning the entire `scripts/emulators` group outside the sandbox passed all 28 files with 543 passes and 25 capability skips. No unresolved regression failure. This was a split verification, not a single green invocation. |
| Static and build checks | `npm run typecheck` passed. `npm run lint` passed with zero warnings and zero errors. `npm run build` passed and generated 36 of 36 static pages. `git diff --check` passed. |

The default regression skips opt-in emulators. Of its 2,732 skips, 2,657 were Growth tests covered separately with the three Growth flags. The three unrelated Foundation, Goals and Schedule integration suites accounted for 50 intentional opt-in skips. Another 25 file symlink tests require Windows symlink creation capability, which the tooling probe reported unavailable. Those 75 checks remain unverified here. The local Firebase CLI reported other emulator instances and SDK metadata lookup warnings. The isolated test projects and configured loopback endpoints completed successfully.

**UI handoff** - Ready for Growth UI development. The backend checks found no remaining blocker for that work. Browser and deployment checks remain separate.

## Remaining verification and limitations

- Verify browser account switching and cancellation during in-flight reads, sign-out, expired sessions, stale versions, and safe retry with the original operation ID after an ambiguous response.
- Exercise UI selection under archived ancestors, retained historical links, void and restore timelines, partial Career dates, timer completion and dependent path updates against the emulators. Confirm unavailable choices are disabled without hiding historical labels.
- Measure large workspace reads and revision timelines with representative data before deciding on pagination or new indexes. Emulator tests do not establish production latency, deployed rules or live contention behavior.
- Keep the Vite loader migration separate from Growth. No UI, deployment, saved-data migration or production rule verification was performed.

## Earlier checkpoint

The 2026-12-13 checkpoint (6B.5A.2f.3) recorded 1,874 organization server tests, 706 shared organization utility tests and a full regression of 33,592 passes with 75 skips. The results above supersede that checkpoint for the implemented Growth backend.

## 2026-12-18 review on hardening/growth

See [the independent audit](hardening-audit.md) for updated commands and results. The historical server command above points to development ports and is superseded by npm run test:growth:server. Keep the 8185 client run separate.

- H001 through H011 were already resolved. The isolated server runner also supplies Auth for H010-related client access tests.
- H012 remains non-blocking. The current loader still runs and warns about future compatibility.
- Calendar rollover was resolved in this review. Local security script coverage now includes Schedule, Habits, Journal, Goals and Settings.
- Account switching, ambiguous responses, editor transitions and historical selection still need browser verification. Treat this as a release sign-off gap. The checklist is in the audit.
- Large collection and timeline measurements remain non-blocking follow-up work. Live rules verification and migration are outside the local review.
