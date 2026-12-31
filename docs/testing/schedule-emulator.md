# Schedule emulator integration tests

The standalone Schedule emulator suite uses the demo Firebase project `demo-shangri-la` and a local Next.js API server. It never targets production services.

From PowerShell, in separate terminals:

```powershell
firebase.cmd emulators:start --config firebase.json --only auth,firestore --project demo-shangri-la
```

```powershell
$env:NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true"
$env:NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID = "demo-shangri-la"
$env:NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT = "9099"
$env:NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT = "8085"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8085"
$env:SCHEDULE_TEST_API_URL = "http://127.0.0.1:3101"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3101
```

Then run the suite from a third terminal:

```powershell
$env:SCHEDULE_EMULATOR_TESTS = "1"
$env:SCHEDULE_TEST_AUTH_PORT = "9099"
$env:SCHEDULE_TEST_FIRESTORE_PORT = "8085"
$env:SCHEDULE_TEST_API_URL = "http://127.0.0.1:3101"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8085"
npx.cmd vitest run src/services/scheduleEmulator.integration.test.ts
```

The test must be run only with the emulator processes above. Stop both processes after the run.
