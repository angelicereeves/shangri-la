# Onboarding and Appearance hardening

## Findings

| Severity | Finding and correction |
| --- | --- |
| High | Configurable emulator settings accepted malformed demo IDs, ambiguous port syntax, duplicate ports, and config paths that could escape the worktree. The script now rejects these inputs and validates the real config location, loopback endpoints, and runtime ports before startup. The default project and ports are preserved. |
| Medium | An accent-only save could leave a theme preview behind, a reset could retain a conflicting color, and a pending save could affect a newer preview. A common field-level save path now checks the exact Firebase user and only reconciles the preview captured by that save. Changing only the theme preserves the saved accent. |
| Medium | Incomplete hex input could appear to save the previous selected color. Settings disables save while the draft is invalid. Onboarding disables continue, skip and save-and-exit until the draft is resolved, and the picker follows external resets. |
| Medium | Onboarding work was keyed to UID rather than the Firebase session object. Operation cleanup now checks its session, and a transient preference refresh failure does not turn a committed completion into an onboarding failure. The profile refresh still determines whether the dashboard is available. |
| Medium | Nested previews inherited root foreground tokens, and some destructive dialogs used white on the light pink dark-mode danger surface. Preview scopes now define their foreground tokens. Schedule, Habits and Journal use a semantic foreground for destructive buttons. |

## Verification scope

- Automated coverage includes all 16 base theme and mode pairs, the actual Midnight CSS surfaces, accent presets and edge colors, provider Strict Mode cleanup, the picker draft, and the emulator startup guards. Focused token checks are not a full WCAG conformance audit.
- Firebase emulator coverage exercises owner and foreign accounts, direct malformed preference and onboarding writes, missing and null accents, lowercase normalization, concurrent partial writes, legacy onboarding, and atomic completion. The Schedule, Settings and Goals security suites were also run.
- Chrome at a narrow desktop window verified the six-step flow with a disposable account, invalid hex blocking Continue, lowercase normalization, reload at the next step, the completion summary, and the dashboard redirect. Settings verified the committed custom accent, accent-only persistence after reload, clearing preview state, switching away from and back to Midnight, monochrome reset, and saving System mode. Schedule rendered with the saved appearance.
- The Chrome pass preceded the final invalid-draft abandonment and destructive foreground follow-ups. Automated checks cover the final code. Further browser coverage should include native picker interaction, operating-system preference transitions, sign-out and sign-in persistence across modes, interrupted onboarding on two devices, and representative populated Habits, Journal, Goals and Schedule views. Verify gradients, calendars, charts, focus order and screen-reader output across supported desktop and mobile browsers.
- Firebase export shape and path-safety tests run without the original snapshots. The startup guard validates project configuration, but the import pipeline does not independently establish the originating project of an unlabeled Firebase export. Keep such exports tied to their originating demo workspace until there is an explicit provenance format for portable snapshots.

Release the application and its appearance-capable Firestore rules together. Legacy appearance records may omit the custom accent. No production migration is needed for that field.
