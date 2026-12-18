# Growth hardening audit

18 December 2026 · angelicereeves/shangri-la · feature/growth at 812979d → hardening/growth

## Decision and scope

The main product finding was stale practice reporting across midnight. The test changes separate development and verification data and accommodate observed contention. No schema, authorization, production configuration or historical data changes were necessary. **Not ready for release** pending browser sign-off on account isolation, pending operations and draft recovery. No confirmed critical or high defect remains from the checks performed. The three medium findings below were corrected. The branch is ready for engineering review.

The initial checkout matched origin/feature/growth. Local tsconfig.json formatting and additional smoke-test includes and untracked docs/goals/ were excluded. The supplied baseline reported a clean typecheck, lint and build (36 pages), 470 files with 168,483 passes and 32 skipped files with 2,732 skips, 673 Growth assertions, 84,908 server passes across split runs and one unresolved client timeout. These are historical figures. All runs below overlap.

## Findings and corrections

| ID | Severity | Evidence, impact and resolution |
| --- | --- | --- |
| GH-01 | Medium | Leave Overview open over midnight without changing any sessions. useGrowthOverview memoized the chart and Monday totals only by session data. PracticeWorkspace also had no wake-up for weekly totals. A local midnight timer now wakes both views, recalculates after visibility changes and cleans up on unmount. It computes the next calendar midnight instead of adding 24 hours. No Firestore refresh is required. usePracticeDay.test.tsx advances through two midnights including Berlin's short Sunday. |
| GH-02 | Medium | The server fixtures and Journal script referenced occupied development ports 8085 and 9099. Running verification there risked mixing test records with active work. Firestore alone also left reservation client authentication unavailable. The new server command starts both services, checks host agreement and uses isolated ports throughout the server and API suites. Journal now requires two explicit non-development ports. Verified with the development listeners still running. |
| GH-03 | Medium | Run the isolated client suite under load. Creation passed in 3.543 s, but independent completion and competing updates timed out at 5.023 and 5.029 s. On a second pass the same-operation progress replay timed out at 5.035 s. Four Learning cases now allow 30 s individually. No test assertions or global defaults changed. The focused run took 3.639 s for creation, 3.498 s for completion, 3.412 s for replay and 10.148 s for competing updates. |

The createUnit transaction reads the parent, sibling units and progress history, then creates the unit and updates the same parent projection and event stream. Concurrent writers must agree on that sequence. Receipt deduplication similarly coordinates same-ID retries. Variability is consistent with emulator contention and transaction retry delays. Exact retry counts and the cause of the original timeout were not instrumented. The test checks the three returned IDs in order, total 3, completed 0, version and sequence 4, events 4 through 1 and final projected count 3. No lost write was observed. Removing coordination would risk inconsistent progress.

## Review evidence and limits

- Mutations and rules. Reviewed request size enforcement and operation-specific parsing in the Growth route, authenticated user propagation, receipt lookup before execution, target checks on replay and fresh results, and receipt creation in the transaction. The rules scripts exercise client permissions separately from Admin execution. No changes to privileges or validation.
- Organization and skills. Used the reservation, hierarchy, lifecycle, owner, assessment and revision suites to cover archived holders, moves, order, version conflicts and correction history. The prior register records the detailed reservation invariants.
- Learning, practice and paths. Checked unit projection and contention, recorded-only practice totals, Monday boundaries, full duration credited once per distinct skill, archived-step exclusion and aggregate membership validation. Timer, revision, dependency, lifecycle and rollback cases rely on the integration suites.
- Personal and career. Reviewed editor cancellation and pending guards, career history reads bracketing the revision query and nullable requirement satisfaction and assessment coverage. Date precision, associations, filtering and lifecycle behavior rely partly on automated tests. Readiness is a record of requirements, never an employment forecast.
- Retrieval and UI. Query identity includes scope and generation. Cleanup aborts requests and results check cancellation. Overview gates metrics on source readiness, shares the mutation refresh revision and supports manual refresh. Workspace reads are independent, so concurrent external writes can produce mixed snapshots. No real-time external-write guarantee. Path details disable close with an open editor or pending save. Step, personal and career editors check shared draft protection on close. Shared navigation checks unresolved operations again after confirmation and registers beforeunload. Automated guards cannot establish actual browser focus, native unload behavior or account-switch rendering.
- Performance. Practice calendar updates reuse loaded sessions. Large histories, whole-workspace reads, production latency and deployed indexes remain unmeasured. No speculative indexing, pagination or feature expansion. This was targeted source inspection with broader suite coverage, not a line-by-line proof of every handler or UI transition.

## Reproduction

Use a fresh shell with no production credentials or emulator imports. Use the repository Firebase CLI through npm. No import, export, backup or reset commands are needed.

1. Run npm run test:growth:server. This invokes emulators:exec for demo-shangri-la with firebase.growth-server-test.json (Firestore 8285 and Auth 9299). Both GROWTH_EMULATOR_TESTS and GROWTH_API_EMULATOR_TESTS are set by scripts/test-growth-server.mjs. Change the JSON to select another free loopback pair.
2. In PowerShell, set $env:GROWTH_CLIENT_EMULATOR_TESTS='1' in a separate shell and run the following. Substitute the Learning integration file for the directory to repeat the focused run.

~~~powershell
node_modules/.bin/firebase.cmd emulators:exec --config firebase.growth-client-test.json --only firestore --project demo-shangri-la-growth-client "npm test -- src/features/growth/client --maxWorkers=1 --reporter=verbose"
~~~

3. For the six security scripts use a separate copy of the server config with ports 8385 and 9399. Start both emulators with demo-shangri-la. In the API shell set FIRESTORE_EMULATOR_HOST=127.0.0.1:8385, FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9399, NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true, NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID=demo-shangri-la, NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT=9399, NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT=8385 and SHANGRI_LA_ISOLATED_DEV=1. Start npm run dev -- -H 127.0.0.1 -p 3317. Run this in another PowerShell window once ready.

~~~powershell
foreach ($prefix in 'GROWTH','JOURNAL','GOALS','SETTINGS','SCHEDULE','HABIT') {
  Set-Item "Env:${prefix}_TEST_AUTH_PORT" 9399
  Set-Item "Env:${prefix}_TEST_FIRESTORE_PORT" 8385
  Set-Item "Env:${prefix}_TEST_API_URL" http://127.0.0.1:3317
}
foreach ($module in 'growth','journal','goals','settings','schedule','habits') {
  node "scripts/test-$module-security.mjs"
  if ($LASTEXITCODE) { throw "$module security failed" }
}
~~~

Settings uses the GOALS port variables. Stop the isolated processes when finished. Do not run Habits or Schedule without overrides. The audit used a temporary emulators:exec wrapper and removed it after shutdown.

## Verification

- The six security scripts exited 0. Growth 673, Journal 47, Goals 334, Settings 20, Schedule 45 and Habits 99 passed. Denials are expected for negative permission assertions. These are local results only.
- Client with emulators on 8185, first run 18 files passed, one failed, 1,372 passed and two failed. Second run 18 files passed, one failed, 1,373 passed and one failed. Final Learning file 56/56 passed. A final complete repeat passed 1,374/1,374 across 19 files with no skips. Concurrent creation took 7.000 s, directly reproducing a duration over the old limit with all assertions intact.
- TZ=Europe/Berlin npm test -- usePracticeDay overviewAnalytics useGrowthNavigationProtection --maxWorkers=1 passed 34 tests in four files.
- Browser access host unavailable on both tab creation and browser inventory. No browser tests passed or failed. The isolated Next API did respond to security tests.

- npm run test:growth:server passed all 85,108 tests in 120 server and API files with no skips in 1,130.28 s. Firebase reported script exit 0. PowerShell reported 1 for the outer redirected command despite that successful inner result. The SDK logged metadata lookup warnings and the CLI warned about multiple local instances.
- npm test -- --maxWorkers=3 ran 503 files. 469 passed, two failed and 32 skipped. 168,482 tests passed, two timed out and 2,732 skipped. The two failures were repeated backup promotion and unresolved recovery workspace preservation. npm test -- scripts/emulators/promoteSnapshot.test.mjs scripts/emulators/promoteSnapshot.recoveryPaths.test.mjs --maxWorkers=1 --testTimeout=30000 passed both files and all 48 tests. No backup code or defaults changed. The full run overlapped the final hook refinement. The focused calendar and navigation checks ran after it.
- npm run typecheck completed without diagnostics. npm run lint passed cleanly after correcting a hook dependency warning. npm run build generated all 36 pages. git diff --check passed.

## Browser release checklist

Use the isolated API environment above and two disposable accounts. Record browser, viewport, console output and results.

1. Create a domain, category, subcategory and tag. Move and reorder siblings, archive the ancestor, check disabled choices and historical labels, then restore. Test invalid and external custom color changes.
2. Create and assess a skill, correct it and inspect history. Link learning, create units in two tabs, complete and correct progress. Compare totals, versions and event order.
3. Save a manual session. Start, pause and resume a timer across navigation and reload. Complete, correct, void and restore. Check revisions, week rollover and seven local days against source sessions.
4. Create a path and reorder steps. Reject cycles and premature completion. Edit dependencies, cancel a dirty nested editor, then finish prerequisites and complete the path. Archive and restore where allowed.
5. Edit and filter personal interests and areas with tags and favorites. Create a career direction, change status, add a role and check missing and archived requirements. Correct partial dates and void and restore experience. Inspect each revision.
6. For each editor try direct close, tabs, Back, reload, duplicate submit, stale version, failed response and same-operation retry. Check one toast, retained failures, successful closure, return scroll and focus. Switch accounts during reads and expire a session. Confirm no prior user content appears.
7. Compare empty, loading, failed and refreshed overview panels with the workspaces. Repeat keyboard-only at desktop and 320 px in light, dark and custom themes with reduced motion. Check contrast, progress labels, dialog focus and console warnings.

## Deferred items

H001–H011 already resolved at the base, including H002, H010 and H011. H012 remains a non-blocking project tooling migration. Browser workflows and account transitions remain outstanding verification. Representative scale measurement is non-blocking absent demonstrated production degradation. Production deployment, live rules validation and saved-data migration are outside this local audit.
