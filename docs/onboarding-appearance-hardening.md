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


## Final verification follow-up

### Corrections

| Severity | Reproduced behavior | Correction and regression |
| --- | --- | --- |
| Medium | Chrome showed the saved status while an invalid hex draft was open in Settings, even though Save was disabled. | The status now asks the user to correct or cancel the draft. A page-level test verifies the message and disabled Save. |
| Medium | If a Firebase User object was reused after sign-out and another account visit, the earlier unsaved preview could reappear. A pending save could still belong to the departed session. | ThemeProvider clears preview and saving state on session changes, checks mounted session identity at save entry and completion, and preserves the new account's committed appearance. The regression exercises delayed saves, sign-out, a different account and return to the original User object. |
| Medium, local tooling | The backup format could not distinguish a labeled export from another demo project. A mistaken restore could expose another worktree's test records in the current emulator. | Newly created CLI exports carry a versioned project label. A foreign label blocks preparation, restore, or replacement of a foreign primary through save. Synthetic tests cover matching, mismatched and malformed labels, staging and legacy handling. |

### Verified in Chrome

- A disposable account completed new-account onboarding. On the Midnight step, the native color control was opened and dismissed with Escape. The observable value remained unchanged. The modal could not be inspected with the automation surface, so native custom color selection and confirmation remain unverified.
- An overlong hex paste remained visible and invalid. Continue, Skip and Exit were disabled. Switching from Midnight to Lagoon dropped the invalid draft and re-enabled navigation. Pure black could then be entered in Midnight, persisted through onboarding, and was observed in Settings.
- Settings opened and dismissed the native control, showed an overlong draft without truncating it, disabled Save, and returned to the committed black accent on Cancel.
- A completed disposable account with an Amber Midnight accent and System Light rendered the dashboard, two Schedule activities, two Habits and an existing check-in note, two Journal entries, and two Goals. Goals Statistics showed two measurable goals and two creation events. After switching to explicit Dark, the Amber accent remained and Journal still rendered its entries. The dark Journal delete dialog had a readable destructive action and accessible dialog labels. No deletion was confirmed.
- The invalid-status follow-up is covered in the automated page test. The browser test that exposed the previous copy preceded that correction.

### Merge-readiness verification

- Chrome DevTools changed the live `prefers-color-scheme` preference from light to dark and back. System followed the setting with a saved Amber accent and with an unsaved Violet preview. Explicit Light and Dark both held when the emulated preference changed. System also followed the browser preference during onboarding.
- Two disposable accounts completed onboarding on isolated Firebase emulators. Account A retained Midnight, System, and Amber (`#F59E0B`). Account B started with fresh onboarding, completed it in explicit Light, saved Crimson (`#EF4444`) in Settings, and retained it after reload. Returning to Account A restored its original settings and discarded the unsaved Violet preview.
- With Chrome offline, Account A started saving Violet and showed a disabled Saving button. After sign-out, reconnecting and signing into Account B showed only its committed Light and Crimson appearance. The focused provider regression covers delayed completion after session replacement, including reuse of the original Firebase user object.
- The integration review confirmed that Foundation, Schedule, Habits, Journal, and Goals are present in the candidate. The earlier Chrome pass exercised populated module views, and the 21,692 passing automated tests cover the hardening commit. The merge-readiness update changes documentation only.

### Nonblocking browser follow-up

- Native chooser selection and confirmation, including save and refresh with a native-selected color, require a manual desktop check. The Chrome automation could open and dismiss the chooser in onboarding and Settings but could not inspect or operate its native controls.
- Native OS preference changes and interrupted onboarding across devices were outside the final Chrome pass. Browser media emulation covers live theme switching, and emulator integration covers competing onboarding writes.
- Complete the populated edit, history, calendar, heatmap and lifecycle interaction matrix. Verify gradients, charts, focus trapping and restoration, and screen-reader output across supported desktop and mobile browsers.

### Snapshot recovery

Existing snapshots are left unmodified. Inspect the origin of an unlabeled legacy snapshot before restoring with `npm run emulators:restore -- --allow-unlabeled`. That flag cannot override a foreign or malformed label. Export labels guard against mistakes and do not authenticate the origin of an externally edited file. No populated development snapshot was opened or used for this test.
