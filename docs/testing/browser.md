# Browser verification

The browser suite uses Playwright with Chromium and WebKit. It starts a fresh
Auth and Firestore Firebase emulator session and creates an isolated browser
owner and recipient accounts during setup. No production Firebase
configuration is used and the emulator session is not exported.

Install dependencies and browser binaries once:

```bash
npm install
npx playwright install chromium webkit
```

Run the responsive suite with a disposable emulator session:

```bash
npm run test:browser
```

Run only Chromium when WebKit is not installed:

```bash
npm run test:browser:chromium
```

The suite currently checks rendered module layouts at 320, 375, 390, 430,
768, 1024, and 1440 pixels, document overflow, Relationship navigation
visibility, and shared native-control/button bounds. Reports and traces are
written to `test-results/`, which is ignored and must not be committed.

The Relationship smoke test uses both isolated accounts to exercise
connection-code redemption, invitation notification click-through/read state,
and invitation acceptance.
