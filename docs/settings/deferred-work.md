# Settings — Deferred Work Register

## Implementation Status

All eleven planned Settings sections are implemented.

Functional browser testing, TypeScript validation,
linting, regression testing and targeted Firestore
integration checks have passed.

Comprehensive hardening remains pending.

## 1. Profile

- Implement secure profile photo uploads.
- Establish Firebase Storage authorization rules.
- Add image validation and size restrictions.
- Handle replacement and cleanup of old photos.
- Support real-time profile synchronization.
- Review concurrent profile updates.
- Protect unsaved profile changes during navigation.

## 2. Account Security

- Verify production email delivery.
- Review email synchronization across authentication sessions.
- Harden concurrent credential changes.
- Review authentication session replacement.
- Expand automated account security coverage.
- Consider session management and multi-factor authentication.
- Verify sensitive operations require appropriate authentication.

## 3. Appearance

- Audit all sixteen theme and appearance combinations.
- Verify text contrast and accessibility.
- Review initial theme rendering and hydration behavior.
- Review existing Midnight theme compatibility.
- Test system appearance changes during active sessions.
- Expand reduced-motion coverage.

## 4. Language and Region

- Implement interface translation infrastructure.
- Expand supported regional formatting options.
- Strengthen locale validation.
- Review timezone aliases and browser compatibility.
- Integrate measurement preferences into future modules.
- Verify daylight-saving and calendar boundary behavior.

## 5. Modules and Features

- Define dependencies between modules and supporting features.
- Integrate feature preferences into future modules.
- Verify disabled features preserve existing personal data.
- Review direct-route and navigation consistency.
- Reconcile feature definitions during branch integration.

## 6. Dashboard

- Implement the seven planned data-driven widgets.
- Integrate schedule, hydration, mood, priorities,
  habits, goals and daily reflection data.
- Respect individual widget visibility preferences.
- Respect module and feature availability.
- Review historical dashboard preference compatibility.
- Expand permanent Firestore rules coverage.

## 7. Wellness

- Integrate hydration targets into hydration tracking.
- Integrate sleep targets into sleep tracking.
- Apply regional measurement preferences consistently.
- Review target validation and practical numeric limits.
- Protect unsaved wellness changes during navigation.
- Review concurrent target editing.

## 8. Notifications

- Implement notification delivery infrastructure.
- Establish notification scheduling and timezone behavior.
- Support browser notification permissions where appropriate.
- Determine supported delivery channels.
- Respect the master notification preference.
- Respect individual reminder preferences.
- Prevent duplicate or outdated reminders.
- Implement cancellation and rescheduling behavior.
- Consider quiet hours and configurable reminder times.

## 9. Privacy and Security

- Enforce connection preferences in trusted backend logic.
- Establish relationship authorization and ownership rules.
- Prevent unauthorized personal information disclosure.
- Define connection revocation behavior.
- Review shared-data retention and deletion policies.
- Establish production privacy documentation.

## 10. Data Management

- Integrate Goals data after branch reconciliation.
- Integrate future personal-data modules.
- Review nested collection coverage.
- Review export serialization edge cases.
- Verify timestamp and numeric precision.
- Review reserved serialization marker collisions.
- Evaluate export size and document-count limits.
- Review memory consumption and large dataset performance.
- Consider streaming and bounded response processing.
- Implement appropriate request throttling.
- Review server-side cancellation behavior.
- Expand API and browser download tests.
- Consider import and restoration architecture.
- Implement permanent account deletion according to
  docs/settings/account-deletion.md.

## 11. About

- Maintain accurate application version information.
- Establish release notes and changelog conventions.
- Add production support information when available.
- Add applicable legal and privacy documentation.

## 12. Shared Settings Architecture

- Harden authentication session lifecycle handling.
- Review same-UID session replacement.
- Review preference subscription and refresh races.
- Prevent stale or pending preference state adoption.
- Review overlapping preference writes.
- Implement appropriate subscription error recovery.
- Review offline behavior and reconnection.
- Review mutation cancellation and component unmount behavior.
- Distinguish committed writes from refresh failures.
- Expand provider and hook lifecycle tests.
- Review accessibility and keyboard navigation.
- Verify responsive layouts across supported screen sizes.

## 13. Library Removal Compatibility

- Preserve historical schedule links referencing Library.
- Prevent new links to the retired Library feature.
- Simplify temporary compatibility logic.
- Add permanent automated Firestore compatibility tests.
- Verify retired navigation and route references remain absent.

## 14. Development Infrastructure

- Review cached Firebase Admin initialization safeguards.
- Verify emulator configuration isolation.
- Investigate snapshot test timeouts under concurrency.
- Preserve existing emulator persistence workflows.
- Reconcile Settings changes with Goals and Habits branches.
- Review overlapping Firestore rules and preference contracts.
- Verify compliance with repository AGENTS.md instructions.

## Completion Policy

Deferred functionality must not be presented as operational
until its implementation and verification are complete.

Existing user data must be preserved during future migrations.

Comprehensive hardening should be performed before merging
the Settings feature into the production integration branch.


## Settings hardening follow-up

- Preference updates reconcile through committed snapshots. Explicit refresh reads the server, and stale async work is guarded against authentication session replacement. Initial offline bootstrap, listener recovery, and two-tab and reconnection behavior still need end-to-end coverage. The bootstrap path can display cached values before the committed listener resolves.
- Firestore checks cover owner-only preferences, independent field changes, malformed nested privacy and notification updates, and legacy Library preference retention. Deploy the application and preference rules together. The rules accept unchanged legacy maps on unrelated writes.
- Appearance regressions cover token contrast for all 16 palettes, including Golden Light. Chrome covered Emerald Light and Dark, saved Dark across reload, and previewed Midnight Dark. Verify System changes, reduced motion, initial paint, full keyboard flow, cross-module layouts and persistence across sign-out in a separate browser pass.
- Schedule now validates full activity lists on the authenticated server before structural writes. Firestore binds each short-lived, client-inaccessible approval to the exact lists, document identity and prior update timestamp. The existing ownership, revision and finalized-day rules still apply. Historical links can survive edits and reordering. New templates, duplicates and recurring revisions do not inherit retired links. Daily history retains existing links through reconciliation, and new snapshots omit retired links.
- When releasing, publish the Schedule validation route and its client together with the Firestore rules, and apply the index configuration with TTL for validation records. The rules enforce expiration independently of background deletion. Refresh older open clients before making structural Schedule edits. No migration of historical Schedule documents is required.
- Remaining browser work is predeployment coverage. Exercise a legacy Schedule edit and recurring split in Chrome, then verify password reauthentication, verified email changes, export download, Settings across tabs and offline reconnection, all appearance modes and representative viewport and keyboard flows. The emulator suites cover the confirmed Schedule integrity defect and app service entry points. Production email delivery remains a separate environment check.
- Export checks cover authentication, ownership, request size, cancellation, category validation and response headers. Production mail delivery, revoked and expired credentials, account changes in a live browser, and browser attachment download still need coverage. Export remains read-only and Goals export remains deferred.
- Account deletion, profile photos, notification delivery, translations, onboarding appearance selection and new wellness or module functionality stay deferred per product scope.
