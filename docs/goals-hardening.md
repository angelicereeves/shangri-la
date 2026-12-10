# Goals hardening audit

## Baseline

The clean remote branch `feature/goals` and the starting point of `feature/goals-hardening` both resolved to `4ea705e0ba8541d498450beb0c42a785ed22549a`. Verification used Node 24, Java 21 and Firebase CLI 15.37. The isolated `demo-shangri-la` emulator used Auth on 19099 and Firestore on 18085 because the Cloud workspace already listens on the repository's Firestore port 8085. The rules and indexes came from the checkpoint.

- The default production build passed with demo Firebase public configuration. The default Vitest run passed 21,190 tests in 193 files, with 11 opt-in emulator cases skipped across two files.
- TypeScript passed. ESLint reported one missing dependency warning in `useGoalPersonalWriting.ts`.
- Firestore loaded the baseline rules. All 133 checks in the standalone security script and all seven opt-in Goals service integration tests passed. Some emulator runs emitted a credential metadata lookup warning from the Admin SDK. The emulator-backed assertions and cleanup completed.
- npm emitted locked-dependency deprecation and install-script notices. The lockfile was used as supplied.

## Prioritized audit plan

| Priority | Observed findings | Work and verification |
| --- | --- | --- |
| High | Root rules check broad status membership and counter increments, while the domain service defines legal transitions. Some revision and root maps have shallow validation. Milestone links and organization associations rely in part on client-side checks. | Harden write invariants and test them against Firestore. Keep valid creation, lifecycle, progress, archival and revision batches covered. |
| High | Recurring definition revisions use deterministic paths, and occurrence mappings are immutable. Occurrence rules check recurrence bounds and atomic goal creation with matching identity and timestamp, but omit the generated goal's planning dates and calendar alignment. | Verify period boundaries, mapping provenance, concurrent generation and competing template revisions. |
| High | Bulk weighting reads the goal and its children before a transaction and rechecks the expected parent version in the transaction. Existing emulator coverage omits weighting, organization and writing races. | Exercise these transactions, verify child and parent versions, inspect batch budgets and replay after weighting changes. |
| Medium | A detail refresh clears the rendered goal, which unmounts the writing workspace. Writing also explicitly resets its filters after a successful save. | Preserve same-goal workspace state, prevent mutations while data refreshes, and test conflict recovery and account changes. |
| Medium | Recurrence creation uses default measurement and editing changes only the title. Category filtering exists in Manage. Goal cards do not show category names. Lists for writing, recurrence and organization fetch whole collections. | Audit entry points, implement missing controls and use measured read patterns to prioritize pagination or shared queries. |
| Medium | Goals-specific tests heavily cover pure calculations and schemas, with no checked-in Goals hook or component tests at the checkpoint. | Run behavior tests through the public hooks, service entry points and supported browser workflows. |

## Completed changes

### Goal root write validation

Firestore now rejects unknown root keys, malformed association containers, new category links without an active category owned by the account, invalid lifecycle transitions, and content edits while archived. Existing category links can remain when the category is archived. The emulator's 1,000-expression ceiling ruled out adding full lifecycle-map validation to every root write. Shape checks on nested measurement and revision data and full reference validation for list associations still require review.

Verified 138 standalone security checks and seven Goals integration tests, including the existing valid lifecycle, progress, revision and archival transactions.

### Transaction and historical integrity

- A weighting-mode change previously validated the candidate configuration against the old projection and failed before writing. The calculation now constructs the allocation from validated existing documents, then validates the updated configuration and projection together.
- Cross-tab races can reach Firestore rules before the SDK reports a stale transaction. Goal edits, lifecycle changes, personal writing, weighting and recurring definition mutations now read the authoritative version after a transaction failure that could indicate a conflict. They report a conflict only when that read confirms a newer version.
- Lifecycle transitions now require the matching immutable event in the same commit, using a version-derived event ID. Existing event IDs remain readable. The updated client and rules should be rolled out together because a client already open on the baseline writes lifecycle events under random IDs.
- The rules reject new action references to missing, archived or unrelated milestone documents. A writing archive or restore cannot also edit the entry's content.
- Emulator tests cover competing custom weights, a reflection racing with goal archival, optional-field clearing and archival round trips, and removal of an archived category link while the historical configuration still retains it.

### Recurrence and organization

- The Goals dashboard now mounts Recurring. Generation uses the regional date and the next Goals display order, and a goal-list refresh preserves the Recurring view.
- Recurrence templates support measurement, description, associations and the initial status. New associations are validated during template mutations. Recurring definitions and existing occurrence goals retain independent histories.
- Occurrence lookups now derive the ID from the validated period date. This repairs repeat generation, including the concurrent-generation recovery path. Firestore verifies calendar alignment, the generated goal's title, measurement and associations, bounded planning, and the atomic mapping. Integration tests exercise all five frequencies, definition revision races and deduplication.
- Occurrence history reads ordered pages from Firestore. The maximum representable weekly period clips to December 31, 9999.
- Overview and Manage share one category query for filtering and category labels. The detail screen retrieves only linked organization records.

### Editor recovery

Personal writing stays mounted when the same goal refreshes or a conflict triggers a reload. Refresh blocks writes until the current version is available, and successful writes preserve the selected writing tab, filters and page. The query regression tests cover a refresh failure, retry and account switching. The organization, personal writing and recurrence editors use the application's navigation guard for unsaved drafts.

## Follow-up audit fixes

- Goal creation and every advance of the configuration, measurement, planning, and structural counters now require matching immutable revision documents in the same commit. A history counter advance requires a matching event. New revision IDs are derived from the goal document version. Existing revision IDs continue to work when reading history.
- Organization creation, reorder, archive, and restore share a versioned order document for each account and collection. Reorder checks membership after reading that document inside the transaction. Concurrent creates serialize their order allocation, and stale reorders fail without partially moving entries. Existing collections initialize their order document on their first ordering write. Restore keeps the previous position when it is available and appends the item when that position is occupied.
- Emulator coverage exercises a 100-milestone custom weighting commit and its return to equal weighting. The service counts the goal, changed milestones, and immutable history documents against Firestore's 500-write ceiling before committing.

Deploy the updated client and Firestore rules together. The rules require deterministic IDs and the organization order document for new writes. Older clients need to reload before making those changes.

## Final local verification pass

- The Firestore rules validate measurement variants, basic planning bounds, and allowed history event type and category combinations. Measurement and planning validation runs on the matching revision because the emulator showed that applying every check on the root exceeded the expressions budget during valid writes. Recurring definitions validate their templates once, and their immutable revisions must match.
- Milestone weighting uses conservative serialized budgets of 500 KiB per document and 5 MiB per transaction to leave room for Firestore encoding and index overhead. Emulator cases with oversized structural snapshots and multibyte milestone text confirm that a rejection leaves the goal and its milestones intact. A replay test reconstructs the saved projection after repeated weighting changes and milestone archival and restoration.
- Check-ins can select and clear a progress record. The service and rules require new links to reference an effective progress record from the same goal. Existing links remain readable if the record is later voided. Tests verify check-in links, review field clearing, and writing history events. Chromium also exercised recurring pause, resume, archive and restore and created a linked check-in.
- A local merge simulation against the current `main` found no conflicts and produced the same tree as the hardening branch. Merging into `main` would include the full Goals feature. Draft PR #5 still targets the original `feature/goals` checkpoint for a focused hardening review.

## Archived associations and final QA

Recurring generation reads the definition, occurrence mapping, and linked organization items in the same transaction. It retains active links and skips archived ones when creating a new occurrence. A missing link still fails validation. The template and previously generated goals keep their original associations. The Sunday-to-Monday emulator regression archives a category and vision, verifies that the next goal retains its value and aspiration, and proves two competing requests create exactly one new goal.

Firestore now checks the identity, version counters, and envelope of new or changed projections, and checks the structural revision counter and allocation container. Rules reject duplicate association IDs without reducing the 50-ID limit for any association list. Generated goals can inherit only list IDs present in their template, preserve the template tags, and can omit the category only when it is archived.

Chrome QA restored a voided progress record to 60% and verified all four revisions after reload. It also created a vision, a personal value with a color, and an aspiration, archived and restored the aspiration, then saved and reloaded a goal linked to all three. The application has no supported Chrome clock override for rollover, so the calendar-boundary test runs against isolated Auth and Firestore emulators.

## Authoritative Goals writes

The Goals UI sends an operation and its expected version to the Node.js mutation route. The route verifies the Firebase ID token, derives the account ID, validates the operation envelope, and runs the existing Goals services inside a Firebase Admin transaction. Reads that those services previously performed before their local transaction now join the Admin transaction. The transaction is confined to the verified account's Goals collections.

Existing goals are checked against the persisted configuration, measurement, planning, and structural revision histories. The server validates historical references and rebuilds the measurement projection with the existing replay logic before allowing another mutation. Changes then use the existing lifecycle, measurement, structure, and progress operations to compute their results. Firestore rules deny direct browser writes to goals, their children and history, organization records, and recurrence definitions and occurrences. Owner reads still work.

Goal and recurring-template creates and edits validate new association references within the same transaction. Each list still supports 50 entries. Recurring generation filters the template's archived associations inside that transaction and commits the occurrence mapping and new goal together. The original template and prior occurrences remain intact.

Existing valid histories keep their original document IDs and data schema. A regression test edits a goal whose initial revision uses a legacy ID. The server rejects malformed historical state or a noncanonical projection without rewriting saved data. If deployment finds data that was already inconsistent, recover it from a known-good export or review its history before applying a repair. No bulk rewrite is required for valid data.

## Deferred UI and scale work

The branch is a hardening increment. The following items still require verification or implementation and have no approved deferral.

| Priority | Remaining issue | Register coverage |
| --- | --- | --- |
| Medium | Exhaustive keyboard navigation, validation of every appearance input, and large-list performance remain deferred. The basic create, link, archive, and restore paths have direct coverage. Use representative large datasets and a separate keyboard pass before changing selection or paging behavior. Organization, recurring definitions, and writing still fetch whole collections. | H15–H19, H22–H24, H29, H36 |
| Medium | Check-in record selector pagination and distinct writing-link edit history remain deferred. The supported link and clear operations have emulator coverage. Separate link-edit events require a product decision about which relationship changes belong in activity reporting. | H25–H31 |
| Medium | Broader recurrence provenance and activity reporting remain deferred beyond the calendar, concurrency, and archive regression tests. Recurrence-specific events need product semantics, and the calendar boundary is covered at the service layer because Chrome exposes no test clock. | H32–H38 |

Draft PR #5 targets `feature/goals`. A separate PR from `feature/goals` into `main` brings the completed module into the main branch.

## Deployment order

1. Deploy the Node.js route with the matching Firebase Admin project ID and application default credentials. Verify the authenticated endpoint against the intended Firebase project. Use the existing Auth and Firestore emulator environment variables only for development.
2. Release the client that uses the route. If the route and client ship as one Next.js deployment, publish them together.
3. Apply the read-only Goals rules in the same rollout window. Verify an authenticated mutation through the route and denial of a direct Firestore write. Older browser sessions must reload before making Goals changes. Keep the direct-write restrictions in place during an application rollback.

## Server cutover verification

The Goals integration suite exercises the same authenticated HTTP operation wrapper as the app. It covers legitimate edits and structural mutations, invalid saved history and projections, the 50-per-list limit, archived-link filtering and concurrent generation, and legacy revision IDs. The standalone rules suite checks owner reads, anonymous and cross-account denial, and direct client write denial across Goals paths.

| Check | Result |
| --- | --- |
| TypeScript, ESLint with zero warnings, production build, and diff whitespace | Passed |
| Full Vitest with Goals and Schedule emulator suites enabled | 21,206 passed, 25 skipped across 196 files |
| Goals HTTP integration | 34 passed, included in the full Vitest run |
| Standalone Goals Firestore rules checks | 334 passed |

Windows skipped the 25 direct file-symlink tests because creating file symlinks returned `EPERM`. Next.js and Firebase verification ran on isolated ports, with fresh emulator data.

## Verification before the server cutover

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| ESLint | Zero errors and zero warnings |
| Full Vitest suite | 21,224 passed across 196 files, with both emulator suites enabled |
| Goals service integration | 27 passed against the final rules |
| Standalone Goals security checks | 183 passed |
| Production build | Passed with demo public Firebase configuration |
| Chromium smoke test | Passed recurring creation, duplicate generation, paginated history, the generated goal route, draft preservation through refresh and canceled navigation, and filter preservation after saving a reflection at mobile and desktop widths |

The Chromium run used the same isolated emulators. The test registered a demo account and set its onboarding status in the emulator so that the smoke test focused on Goals. The dev server ran from a scratch copy with the two emulator port overrides.

## Reproducing server-backed verification

Run a separate Auth and Firestore emulator pair with the current rules and indexes, no data import, and unused loopback ports. Start a separate Next.js dev server with `FIREBASE_AUTH_EMULATOR_HOST` and `FIRESTORE_EMULATOR_HOST` pointing to that pair and `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true`. Configure both test suites to use those same emulator ports. This example uses a POSIX shell and an isolated API on port 17300:

```sh
npm run typecheck
npm run lint -- --max-warnings=0
export GOALS_TEST_AUTH_PORT=19099 GOALS_TEST_FIRESTORE_PORT=18085
export SCHEDULE_TEST_AUTH_PORT=19099 SCHEDULE_TEST_FIRESTORE_PORT=18085
export GOALS_TEST_API_URL=http://127.0.0.1:17300/api/goals/mutations
GOALS_EMULATOR_TESTS=1 SCHEDULE_EMULATOR_TESTS=1 npm test
node scripts/test-goals-security.mjs
npm run build
```

The build requires the public Firebase variables documented in `.env.example`. Use demo public values for local verification. The standalone rules test requires an explicit isolated Firestore port.

## Baseline source inventory

The list includes the Goals routes, type contracts, persistence and validation files, component and hook implementations, calculation and replay code, fixtures, and Goals-specific test files. Shared infrastructure includes `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `vitest.config.ts`, `scripts/emulators/` and the app's auth and regional clock providers.

<details>
<summary>265 Goals-specific tracked paths</summary>

```text
scripts/test-goals-security.mjs
src/app/(app)/goals/[goalId]/page.tsx
src/app/(app)/goals/page.tsx
src/features/goals/calculation/goalArithmetic.test.ts
src/features/goals/calculation/goalArithmetic.ts
src/features/goals/calculation/goalAssessmentHistoryCompleteness.test.ts
src/features/goals/calculation/goalAssessmentHistoryCompleteness.ts
src/features/goals/calculation/goalAssessmentPeriods.test.ts
src/features/goals/calculation/goalAssessmentPeriods.ts
src/features/goals/calculation/goalAssessmentPolicy.test.ts
src/features/goals/calculation/goalAssessmentPolicy.ts
src/features/goals/calculation/goalAssessmentSlots.test.ts
src/features/goals/calculation/goalAssessmentSlots.ts
src/features/goals/calculation/goalAuthoritativeIntegration.test.ts
src/features/goals/calculation/goalCompletionProgress.test.ts
src/features/goals/calculation/goalCompletionProgress.ts
src/features/goals/calculation/goalExactProgress.test.ts
src/features/goals/calculation/goalExactProgress.ts
src/features/goals/calculation/goalExpectedObservations.test.ts
src/features/goals/calculation/goalExpectedObservations.ts
src/features/goals/calculation/goalHybridProgress.test.ts
src/features/goals/calculation/goalHybridProgress.ts
src/features/goals/calculation/goalInheritanceCompatibility.test.ts
src/features/goals/calculation/goalInheritanceCompatibility.ts
src/features/goals/calculation/goalMaintainRangeProgress.test.ts
src/features/goals/calculation/goalMaintainRangeProgress.ts
src/features/goals/calculation/goalMeasurementCalculation.test.ts
src/features/goals/calculation/goalMeasurementCalculation.ts
src/features/goals/calculation/goalMeasurementConversion.test.ts
src/features/goals/calculation/goalMeasurementConversion.ts
src/features/goals/calculation/goalMeasurementDerivation.test.ts
src/features/goals/calculation/goalMeasurementDerivation.ts
src/features/goals/calculation/goalMeasurementHistoryPreparation.test.ts
src/features/goals/calculation/goalMeasurementHistoryPreparation.ts
src/features/goals/calculation/goalMeasurementHistoryReplay.test.ts
src/features/goals/calculation/goalMeasurementHistoryReplay.ts
src/features/goals/calculation/goalMeasurementInitialization.test.ts
src/features/goals/calculation/goalMeasurementInitialization.ts
src/features/goals/calculation/goalMeasurementReplay.test.ts
src/features/goals/calculation/goalMeasurementReplay.ts
src/features/goals/calculation/goalMeasurementTransition.test.ts
src/features/goals/calculation/goalMeasurementTransition.ts
src/features/goals/calculation/goalMilestoneDerivation.test.ts
src/features/goals/calculation/goalMilestoneDerivation.ts
src/features/goals/calculation/goalMilestoneProgress.test.ts
src/features/goals/calculation/goalMilestoneProgress.ts
src/features/goals/calculation/goalNumericalProgress.test.ts
src/features/goals/calculation/goalNumericalProgress.ts
src/features/goals/calculation/goalNumericalReplay.test.ts
src/features/goals/calculation/goalNumericalReplay.ts
src/features/goals/calculation/goalObservationAggregation.test.ts
src/features/goals/calculation/goalObservationAggregation.ts
src/features/goals/calculation/goalObservationResolution.test.ts
src/features/goals/calculation/goalObservationResolution.ts
src/features/goals/calculation/goalPercentageProgress.test.ts
src/features/goals/calculation/goalPercentageProgress.ts
src/features/goals/calculation/goalProgressOperationApplication.test.ts
src/features/goals/calculation/goalProgressOperationApplication.ts
src/features/goals/calculation/goalProgressRecalculation.test.ts
src/features/goals/calculation/goalProgressRecalculation.ts
src/features/goals/calculation/goalProgressReplayPreparation.test.ts
src/features/goals/calculation/goalProgressReplayPreparation.ts
src/features/goals/calculation/goalProgressResult.test.ts
src/features/goals/calculation/goalProgressResult.ts
src/features/goals/calculation/goalProjectionConsistency.test.ts
src/features/goals/calculation/goalProjectionConsistency.ts
src/features/goals/calculation/goalProjectionRebuilding.test.ts
src/features/goals/calculation/goalProjectionRebuilding.ts
src/features/goals/calculation/goalQualitativeProgress.test.ts
src/features/goals/calculation/goalQualitativeProgress.ts
src/features/goals/calculation/goalRatio.test.ts
src/features/goals/calculation/goalRatio.ts
src/features/goals/calculation/goalStateReconstruction.test.ts
src/features/goals/calculation/goalStateReconstruction.ts
src/features/goals/calculation/goalTransitionArithmetic.test.ts
src/features/goals/calculation/goalTransitionArithmetic.ts
src/features/goals/calculation/goalTransitionDefensive.test.ts
src/features/goals/calculation/goalTransitionSource.test.ts
src/features/goals/calculation/goalTransitionSource.ts
src/features/goals/calculation/goalTransitionStructuralSource.ts
src/features/goals/components/GoalAssociationFields.tsx
src/features/goals/components/GoalCard.tsx
src/features/goals/components/GoalChildEditor.tsx
src/features/goals/components/GoalChildOperationDialog.tsx
src/features/goals/components/GoalChildrenWorkspace.tsx
src/features/goals/components/GoalCreateForm.tsx
src/features/goals/components/GoalDetailNavigation.tsx
src/features/goals/components/GoalDetailOverview.tsx
src/features/goals/components/GoalDetailWorkspace.tsx
src/features/goals/components/GoalEditForm.tsx
src/features/goals/components/GoalLifecycleDialog.tsx
src/features/goals/components/GoalMeasurementEditor.tsx
src/features/goals/components/GoalMeasurementFields.tsx
src/features/goals/components/GoalMilestoneWeightingEditor.tsx
src/features/goals/components/GoalOrganizationCard.tsx
src/features/goals/components/GoalOrganizationEditor.tsx
src/features/goals/components/GoalOrganizationWorkspace.tsx
src/features/goals/components/GoalPersonalWritingCard.tsx
src/features/goals/components/GoalPersonalWritingEditor.tsx
src/features/goals/components/GoalPersonalWritingWorkspace.tsx
src/features/goals/components/GoalPlanningFields.tsx
src/features/goals/components/GoalProgressForm.tsx
src/features/goals/components/GoalProgressHistory.tsx
src/features/goals/components/GoalProgressHistoryDialog.tsx
src/features/goals/components/GoalRecurringWorkspace.tsx
src/features/goals/components/GoalStatisticsElements.tsx
src/features/goals/components/GoalSummaryCards.tsx
src/features/goals/components/GoalsHeader.tsx
src/features/goals/components/GoalsHistory.tsx
src/features/goals/components/GoalsManage.tsx
src/features/goals/components/GoalsNavigation.tsx
src/features/goals/components/GoalsOverview.tsx
src/features/goals/components/GoalsStatistics.tsx
src/features/goals/components/GoalsWorkspace.tsx
src/features/goals/components/goalOrganizationPresentation.ts
src/features/goals/components/goalPersonalWritingPresentation.ts
src/features/goals/hooks/index.ts
src/features/goals/hooks/useGoalActivity.ts
src/features/goals/hooks/useGoalChildStatistics.ts
src/features/goals/hooks/useGoalDetails.ts
src/features/goals/hooks/useGoalHistory.ts
src/features/goals/hooks/useGoalMutation.ts
src/features/goals/hooks/useGoalMutations.ts
src/features/goals/hooks/useGoalOrganization.ts
src/features/goals/hooks/useGoalPersonalWriting.ts
src/features/goals/hooks/useGoalQuery.ts
src/features/goals/hooks/useGoalRecurringDefinitions.ts
src/features/goals/hooks/useGoalWorkspace.ts
src/features/goals/hooks/useGoals.ts
src/features/goals/hooks/useGoalsWorkspace.ts
src/features/goals/mutations/goalProgressMutation.test.ts
src/features/goals/mutations/goalProgressMutation.ts
src/features/goals/mutations/goalProgressMutationEligibility.test.ts
src/features/goals/mutations/goalProgressMutationEligibility.ts
src/features/goals/mutations/goalProgressMutationHistory.test.ts
src/features/goals/mutations/goalProgressMutationHistory.ts
src/features/goals/mutations/goalProgressMutationPreparation.test.ts
src/features/goals/mutations/goalProgressMutationPreparation.ts
src/features/goals/operations/goalActionOperations.ts
src/features/goals/operations/goalArchival.ts
src/features/goals/operations/goalChildHistory.ts
src/features/goals/operations/goalChildOperations.ts
src/features/goals/operations/goalCreation.test.ts
src/features/goals/operations/goalCreation.ts
src/features/goals/operations/goalEditing.test.ts
src/features/goals/operations/goalEditing.ts
src/features/goals/operations/goalLifecycle.test.ts
src/features/goals/operations/goalLifecycle.ts
src/features/goals/operations/goalMeasurementEditing.ts
src/features/goals/operations/goalMilestoneCreation.ts
src/features/goals/operations/goalMilestoneMutation.ts
src/features/goals/operations/goalProgressCreation.ts
src/features/goals/operations/goalStructureOperations.test.ts
src/features/goals/operations/goalStructureSnapshot.ts
src/features/goals/operations/goalStructureUpdate.ts
src/features/goals/recurrence/goalOccurrenceIdentity.test.ts
src/features/goals/recurrence/goalOccurrenceIdentity.ts
src/features/goals/recurrence/goalRecurrenceCalendar.test.ts
src/features/goals/recurrence/goalRecurrenceCalendar.ts
src/features/goals/services/goalActivityLoader.ts
src/features/goals/testing/measurementCompatibilityFixtures.test.ts
src/features/goals/testing/measurementCompatibilityFixtures.ts
src/features/goals/testing/revisionIntegrityFixtures.test.ts
src/features/goals/testing/revisionIntegrityFixtures.ts
src/features/goals/utils/goalChildActions.ts
src/features/goals/utils/goalCollection.ts
src/features/goals/utils/goalDependencyGraph.test.ts
src/features/goals/utils/goalDependencyGraph.ts
src/features/goals/utils/goalFormMeasurement.ts
src/features/goals/utils/goalLifecycleActions.ts
src/features/goals/utils/goalMeasurementDraft.ts
src/features/goals/utils/goalMilestoneReadiness.test.ts
src/features/goals/utils/goalMilestoneReadiness.ts
src/features/goals/utils/goalPresentation.ts
src/features/goals/utils/goalProgressCompatibility.test.ts
src/features/goals/utils/goalProgressCompatibility.ts
src/features/goals/utils/goalProgressForm.ts
src/features/goals/utils/goalProgressHistoryIntegrity.test.ts
src/features/goals/utils/goalProgressHistoryIntegrity.ts
src/features/goals/utils/goalProgressIntegrity.test.ts
src/features/goals/utils/goalProgressIntegrity.ts
src/features/goals/utils/goalProgressMeasurementCompatibility.history.test.ts
src/features/goals/utils/goalProgressMeasurementCompatibility.integration.test.ts
src/features/goals/utils/goalProgressMeasurementCompatibility.test.ts
src/features/goals/utils/goalProgressMeasurementCompatibility.ts
src/features/goals/utils/goalProgressMeasurementCompatibility.types.test.ts
src/features/goals/utils/goalProgressPresentation.ts
src/features/goals/utils/goalRevisionIntegrity.document.test.ts
src/features/goals/utils/goalRevisionIntegrity.history.test.ts
src/features/goals/utils/goalRevisionIntegrity.immutability.test.ts
src/features/goals/utils/goalRevisionIntegrity.integration.test.ts
src/features/goals/utils/goalRevisionIntegrity.references.test.ts
src/features/goals/utils/goalRevisionIntegrity.test.ts
src/features/goals/utils/goalRevisionIntegrity.ts
src/features/goals/utils/goalRevisionIntegrity.types.test.ts
src/features/goals/utils/goalStatistics.ts
src/features/goals/utils/goalStructuralIntegrity.test.ts
src/features/goals/utils/goalStructuralIntegrity.ts
src/lib/firebase/goalReferences.ts
src/lib/firebase/goalSerialization.ts
src/lib/validation/goalAction.test.ts
src/lib/validation/goalAction.ts
src/lib/validation/goalConfigurationRevision.test.ts
src/lib/validation/goalConfigurationRevision.ts
src/lib/validation/goalDocument.test.ts
src/lib/validation/goalDocument.ts
src/lib/validation/goalEntity.ts
src/lib/validation/goalLifecycle.ts
src/lib/validation/goalMeasurement.test.ts
src/lib/validation/goalMeasurement.ts
src/lib/validation/goalMeasurementCompatibility.test.ts
src/lib/validation/goalMeasurementCompatibility.ts
src/lib/validation/goalMeasurementRevision.test.ts
src/lib/validation/goalMeasurementRevision.ts
src/lib/validation/goalMeasurementState.test.ts
src/lib/validation/goalMeasurementState.ts
src/lib/validation/goalMilestone.test.ts
src/lib/validation/goalMilestone.ts
src/lib/validation/goalMilestoneAllocation.test.ts
src/lib/validation/goalMilestoneAllocation.ts
src/lib/validation/goalOrganization.ts
src/lib/validation/goalPersonalWriting.ts
src/lib/validation/goalPlanning.test.ts
src/lib/validation/goalPlanning.ts
src/lib/validation/goalPlanningRevision.test.ts
src/lib/validation/goalPlanningRevision.ts
src/lib/validation/goalPrimitives.test.ts
src/lib/validation/goalPrimitives.ts
src/lib/validation/goalProgressInput.test.ts
src/lib/validation/goalProgressInput.ts
src/lib/validation/goalProgressOperation.test.ts
src/lib/validation/goalProgressOperation.ts
src/lib/validation/goalProgressRecord.test.ts
src/lib/validation/goalProgressRecord.ts
src/lib/validation/goalProgressRevision.test.ts
src/lib/validation/goalProgressRevision.ts
src/lib/validation/goalRecurrence.ts
src/lib/validation/goalRecurringDefinition.ts
src/lib/validation/goalRevision.test.ts
src/lib/validation/goalRevision.ts
src/lib/validation/goalRevisionBase.test.ts
src/lib/validation/goalRevisionBase.ts
src/lib/validation/goalStructuralRevision.test.ts
src/lib/validation/goalStructuralRevision.ts
src/lib/validation/goals.test.ts
src/lib/validation/goals.ts
src/services/goalAssociationValidation.ts
src/services/goalChildMutationService.ts
src/services/goalChildService.ts
src/services/goalEmulator.integration.test.ts
src/services/goalHistoryService.ts
src/services/goalMeasurementEditingService.ts
src/services/goalOrganizationService.ts
src/services/goalPersonalWritingService.ts
src/services/goalProgressService.ts
src/services/goalProjectionService.ts
src/services/goalRecurringDefinitionService.ts
src/services/goalRecurringOccurrenceService.ts
src/services/goalService.ts
src/types/goalHistory.ts
src/types/goalMeasurement.ts
src/types/goalProgress.ts
src/types/goalRevision.ts
src/types/goals.test.ts
src/types/goals.ts
```

</details>
