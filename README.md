This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Firebase Emulator Development

Shangri-La uses local Firebase Authentication and Firestore emulators for development.

Use Node.js 24 LTS for the local toolchain. Set `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true` in `.env.local`. Local API routes that use Firebase Admin also require `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8085`. Development fails if its Firebase emulator configuration is missing.

For isolated local verification, set `SHANGRI_LA_ISOLATED_DEV=1` to use separate Next.js build output. The optional `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT` and `NEXT_PUBLIC_FIRESTORE_EMULATOR_PORT` values select loopback emulator ports. Match them to the server-side emulator host settings.

### Available commands

| Command | Purpose |
| --- | --- |
| `npm run emulators` | Start Firebase and restore the saved snapshot. |
| `npm run emulators:restore` | Start Firebase using the saved snapshot. |
| `npm run emulators:save` | Export and safely save the running emulator data. |
| `npm run emulators:backup` | Create a verified live backup and update the primary snapshot. |
| `npm run emulators:status` | Inspect services, snapshots, backups, locks and recovery evidence. |
| `npm run emulators:fresh` | Start an empty session without importing saved data. |

### Daily development workflow

Use three separate terminals.

Terminal 1 - Firebase:

```bash
npm run emulators
```

Terminal 2 - Next.js:

```bash
npm run dev
```

Terminal 3 - Git, validation and persistence:

```bash
npm run emulators:save
npm run emulators:status
```

### End-of-day workflow

1. Save emulator data while Firebase is still running.
2. Confirm that the save completed successfully.
3. Inspect emulator status.
4. Stop the Next.js development server with Ctrl+C.
5. Stop Firebase with Ctrl+C.

Automatic export on shutdown is intentionally disabled.
Unsaved changes will not survive an emulator restart.

### Persistence directories

| Directory | Purpose |
| --- | --- |
| `.firebase-emulator-data/` | Primary saved snapshot. |
| `.firebase-emulator-backups/` | Independently verified timestamped backups. |
| `.firebase-emulator-staging/` | Temporary exports, operation locks and recovery evidence. |

These directories are excluded from Git.

### Safety protections

- Live exports are validated before replacing saved data.
- Existing snapshots are backed up before replacement.
- Empty exports cannot replace populated snapshots.
- Complete loss of existing Authentication or Firestore data blocks replacement.
- Fresh sessions cannot use the managed save workflow.
- Duplicate emulator startup is rejected.
- Operation locks protect persistence operations from concurrent execution.
- Failed operations may retain recovery evidence for manual investigation.

### Recovery and limitations

Run `npm run emulators:status` if an operation fails.

Do not manually delete operation locks, backups or staging directories without investigating their contents.

Structural validation does not guarantee successful Firebase import.
Firestore export file counts are not document counts.
Port reachability alone does not establish service identity.
Backups are retained until manually reviewed and removed.
Explicit saves are required before shutdown.

### Development baseline

A verified development baseline is stored under:

```text
.firebase-emulator-backups/baselines/
```

The baseline preserves a populated development environment independently of normal saves.
It includes Authentication accounts and saved Firestore application data.

Baseline snapshots are structurally validated and compared against the source using file manifests.
Normal emulator saves do not replace baseline snapshots.

Baselines are local development artifacts and are excluded from Git.
Restoring a baseline requires an explicit, verified snapshot promotion.
Never copy a baseline directly over the primary snapshot.
