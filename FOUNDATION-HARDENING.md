# Shangri-La foundation hardening review

## Executive summary

The foundation already used Firebase-supported authentication persistence, account-owned Firestore paths, transactional initialization and onboarding completion, and revoked-token checks on the Habits deletion API. This review found gaps in how the client reconciled a changed Firebase session, how onboarding compared a draft with the last saved state, how shared rules enforced progression and nested preferences, and how local development selected Firebase resources.

The branch is ready for code review. Release sign-off still needs representative legacy accounts and staged browser verification. The production dependency audit is clean on this lockfile. The development toolchain has outstanding advisories.

## Findings register

| ID | Priority | Subsystem and files | Root cause and impact | Correction and verification | Status |
| --- | --- | --- | --- | --- | --- |
| FND-01 | P1 | Authentication session. `src/providers/AuthProvider.tsx`, `src/services/authService.ts` | The provider suppressed listener callbacks during local operations and could sign out whichever Firebase user was present if an attempt failed. Delayed reads could also finish after an account change or a newer refresh. | Reconcile the actual Firebase session after local operations, scope cleanup to the user returned by the attempt, and guard commits by user identity and request version. Provider regression tests cover failed local login during a cross-tab account change, delayed profile reads, and listener cleanup. | Implemented |
| FND-02 | P1 | Onboarding concurrency. `src/services/onboardingService.ts`, `src/features/onboarding/hooks/useOnboarding.ts`, `src/features/onboarding/OnboardingFlow.tsx` | The write transaction reread progress but compared only its version and completion state. Stale tabs could overwrite newer drafts. A concurrent completion could surface a permission error after the other request committed. | Compare against the last saved validated content inside the transaction, expose a reload path, and verify the final account state when rules reject a competing completion. Integration covers competing writes, progression, concurrent completion and repeat saves. | Implemented |
| FND-03 | P1 | Shared access rules. `firestore.rules`, `src/lib/validation/user.ts`, `src/services/userService.ts` | Profile updates could set completion independently of onboarding. Onboarding writes did not enforce prior steps or monotonic progress, and several preference maps were checked only for their outer type. Malformed settings could make an owner's account data unreadable by app validation. | Rules couple completion to the atomic profile and onboarding write, require preceding steps, and validate dashboard, notification and privacy maps on creation and when changed. The profile update API no longer accepts onboarding status. Integration covers denied writes, ownership, malformed fields and normal completion. | Implemented |
| FND-04 | P1 | Local Firebase. `src/lib/firebase/{admin,client,config}.ts`, `next.config.ts`, `README.md` | Missing emulator configuration could select the production path during local development. The dev output directory and hard-coded ports complicated isolated verification. | Fail closed in development, retain loopback-only client configuration, and support a separate Next.js output directory and loopback ports. Verified with dedicated local services, including the real Habits server API. | Implemented |
| FND-05 | P2 | Appearance preference writes. `src/providers/ThemeProvider.tsx`, `src/services/preferencesService.ts` | Changing reduced motion wrote the cached appearance map and could restore an older theme. | Write only the reduced-motion field. Emulator integration runs a concurrent theme update and checks both choices. | Implemented |
| FND-06 | P2 | Authentication input. `src/lib/validation/auth.ts` | Email strings retained inconsistent case across flows and login had no password input ceiling. | Use one normalization schema, preserve password text, and bound login input while accepting existing short passwords. Schema tests cover these boundaries and password confirmation. | Implemented |
| FND-07 | P1 | Runtime dependency. `package.json`, `package-lock.json` | The Firebase dependency tree resolved websocket-driver 0.8.2, flagged high by the runtime audit. Runtime use of the affected server paths was not demonstrated. | Pin compatible 0.8.3. Rechecked the full and runtime dependency trees and ran the app and emulator suites. | Implemented |

## Implementation and compatibility

- Added `src/providers/AuthProvider.test.tsx`, `src/lib/validation/auth.test.ts`, `src/lib/utils/datetime.test.ts` and `src/services/foundationEmulator.integration.test.ts`. Regional tests cover leap-day boundaries, DST and locale fallback.
- Updated the account, onboarding, preferences, Firebase setup and dependency files listed above. Project documentation now records emulator requirements and local test isolation. Git's commit diff lists all files. No tracked files were removed.
- Account document paths, onboarding version, appearance choices and stored date keys retain their existing formats. The progress comparison works with the existing stored timestamps and legacy schedule-step normalization. New validation for the three preference maps applies when they are written.
- No intentional storage migration, production configuration change, production Firebase write, or feature rollout was performed. Existing Goals code, development data and emulator snapshots were outside the changes.

## Test results

| Check | Baseline | Foundation branch |
| --- | --- | --- |
| Full Vitest | 105 files, 104 passed / 1 skipped. 5,925 tests, 5,896 passed / 29 skipped | 109 files, 107 passed / 2 skipped. 5,933 tests, 5,903 passed / 30 skipped |
| New coverage | None in baseline | Seven regular regression tests, plus one opt-in foundation integration scenario |
| Opt-in Vitest | Default run skipped four Schedule integration tests | Five passed separately on dedicated emulators, including the four Schedule tests and the foundation scenario |
| Schedule rules | Not rerun at baseline | 43 passed, 0 failed |
| Journal rules | Not rerun at baseline | 47 passed, 0 failed |
| Habits rules and deletion API | Not rerun at baseline | 88 passed, 0 failed |
| TypeScript, ESLint, production build | Passed | Passed. The production build used placeholder Firebase client configuration |
| npm audit | 19 total entries, including 2 critical, 2 high and 15 moderate. Runtime-only audit had 1 high | 18 total entries, including 2 critical, 1 high and 15 moderate. Runtime-only audit has 0 |
| Browser | No baseline browser run | Direct signed-out navigation to /dashboard redirected to /login in Chrome on the isolated local server |

There were no default Vitest failures on either branch. Five opt-in skips in the final default run passed separately. Windows denied direct file-symlink creation for the other 25 skips. The repeated-promotion tests passed during the four-worker baseline and final runs without a timeout change. That does not establish the cause of the earlier intermittent timeout.

An early emulator attempt used the wrong isolation settings and failed Habits token verification. The completed run verified all suites against the restored foundation branch. The installed Node.js 26 runtime emitted a superstatic engine warning. Node.js 24 is the recommended local runtime for the installed Firebase tooling.

## Deferred work and release gates

| ID | Priority | Remaining work and reason | Verification and release decision |
| --- | --- | --- |
| FND-D01 | P1 | Development audit still flags Vitest and tinypool as critical and tar as high, plus moderate transitive findings. The development and emulator dependencies need a separately evaluated upgrade and lockfile run. | Resolve before exposing test tooling to untrusted input or network clients. A broader Vitest migration requires approval. Runtime-only audit was clean. |
| FND-D02 | P1 | Representative legacy and malformed account documents were unavailable. A completed profile with a mismatched onboarding version or structurally invalid legacy settings may still need a repair policy. A data migration can affect existing preferences. | Verify examples on staging before production. Agree on a repair policy, then write a targeted migration and roll-forward tests if needed. |
| FND-D03 | P1 | Production Firebase policies and deployment behavior remain unverified. Password-reset and verification action-link delivery, expiration, account enumeration settings, disabled-account handling and any verification requirement depend on the Firebase project or product policy. | Verify the deployed configuration and decide explicitly whether verified email is required. Browser-check the action links and invalid or used codes against a staging project before production. |
| FND-D04 | P2 | Browser accessibility, persisted theme hydration, mobile navigation, keyboard focus and local-date refresh were reviewed in source but lack a full browser and assistive-technology pass. | Run the browser checklist on desktop and mobile before release. No WCAG conformance claim is made. |
| FND-D05 | P2 | Additional concurrency cases remain, including logout during initialization, browser restart persistence, failed and repeated reset requests, and concurrent settings edits outside appearance. Whole-category preference editors still use category writes. | Add deterministic tests and check staged browser behavior. Where two actions update different fields, consider field-specific writes. |
| FND-D06 | P2 | Timestamp and path serialization were sampled. There is no comprehensive compatibility inventory or fuzz coverage for all shared references and persisted values. Navigation is primarily static, with feature gates layered on protected client layouts. | Audit route coverage, review URL and path helpers against every call site and add targeted malformed-data fixtures before broad schema changes. |
| FND-D07 | P2 | Direct Windows symlink cases are unverified. Habits rules also emitted expression-budget diagnostics for some expected denials, although all permitted test cases passed. | Run on a symlink-enabled host and exercise realistic upper-bound writes in the separate Habits review. |
| FND-D08 | P2 | Deployment security headers, staging performance at scale, cross-tab live settings synchronization and exhaustive accessibility were not validated. | Check the deployed headers and Firebase domains, profile representative cold loads and confirm the product's live-settings expectations before introducing new policies or subscriptions. |

### Remaining browser verification

1. Register a disposable account. Check invalid input, duplicate submission, interrupted initialization, reset notices and login error feedback.
2. Complete onboarding in two tabs. Verify a stale draft cannot overwrite newer work, reload restores the saved step, and completion leads to the dashboard after refresh and sign-in.
3. Sign out while a profile or preference request is pending. Use back navigation, log in as a second account and verify the previous account's UI and data never return.
4. Validate email action links, revoked sessions, existing themes, disabled-module direct links, regional date display, mobile layout, keyboard operation and focus restoration.

## Git and integration

- Branch: `feature/foundation-hardening`, based on `78a02e9` from `origin/main`. Review the foundation commit with `git log --oneline origin/main..feature/foundation-hardening`.
- Both existing stashes were preserved. Goals remained at `dd77a87` during the resumed audit. The separate Habits hardening branch was untouched.
- Review the patch and the deferred release gates before merging into main. Deploy the application and rules together through staging so old clients and new rule behavior can be exercised on representative accounts.
- After approval and integration, update the Goals branch from the merged main. Goals should use the current Auth provider, preference helpers, and shared Firebase configuration. Onboarding service callers now require the last-saved progress argument, and completion status is written through the onboarding transaction.


## Settings integration follow-up

The Settings candidate retains its committed preference subscription, session and refresh guards, and field-level appearance writes. Failed login and registration recover the current Firebase session without signing it out. The onboarding rules require an authorized completion in the same commit as the profile transition. The legacy Schedule step still resumes at completion and the combined emulator scenario covers that path.

The integration also upgrades Vitest to the patched 4.1 line, removes Tinypool from the dependency tree, and scopes the patched tar override to Firebase CLI tooling. The production tree retains websocket-driver 0.8.3. The earlier development-audit findings above describe the original Foundation branch. The current npm audit reports no critical or high findings and retains moderate tooling advisories.
