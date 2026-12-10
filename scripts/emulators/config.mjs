import path from "node:path";
import { fileURLToPath } from "node:url";

// --------------------------------------------------
// Project paths
// --------------------------------------------------

const currentDirectory = path.dirname(
  fileURLToPath(import.meta.url),
);

export const PROJECT_ROOT = path.resolve(
  currentDirectory,
  "../..",
);

// --------------------------------------------------
// Firebase project
// --------------------------------------------------

export const PROJECT_ID = process.env.SHANGRI_LA_EMULATOR_PROJECT_ID ?? "demo-shangri-la";
if (!/^demo-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(PROJECT_ID)) {
  throw new Error("Emulator operations require a valid demo Firebase project ID.");
}

export const EMULATOR_SERVICES = Object.freeze([
  "auth",
  "firestore",
]);

export const EMULATOR_HOST = "127.0.0.1";

// --------------------------------------------------
// Emulator ports
// --------------------------------------------------

function readPort(name, fallback) {
  const input = process.env[name] ?? String(fallback);
  const value = /^\d+$/.test(input) ? Number(input) : NaN;
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`Invalid emulator port: ${name}`);
  }
  return value;
}

export const EMULATOR_PORTS = Object.freeze({
  auth: readPort("SHANGRI_LA_EMULATOR_AUTH_PORT", 9099),
  firestore: readPort("SHANGRI_LA_EMULATOR_FIRESTORE_PORT", 8085),
  ui: readPort("SHANGRI_LA_EMULATOR_UI_PORT", 4000),
});

if (new Set(Object.values(EMULATOR_PORTS)).size !== Object.keys(EMULATOR_PORTS).length) {
  throw new Error("Emulator ports must be different.");
}

// --------------------------------------------------
// Emulator endpoints
// --------------------------------------------------

export const EMULATOR_URLS = Object.freeze({
  auth: `http://${EMULATOR_HOST}:${EMULATOR_PORTS.auth}`,
  firestore: `http://${EMULATOR_HOST}:${EMULATOR_PORTS.firestore}`,
  ui: `http://${EMULATOR_HOST}:${EMULATOR_PORTS.ui}`,
});

// --------------------------------------------------
// Persistence directories
// --------------------------------------------------

export const DATA_DIRECTORY = path.join(
  PROJECT_ROOT,
  ".firebase-emulator-data",
);

export const BACKUP_DIRECTORY = path.join(
  PROJECT_ROOT,
  ".firebase-emulator-backups",
);

export const STAGING_DIRECTORY = path.join(
  PROJECT_ROOT,
  ".firebase-emulator-staging",
);

// --------------------------------------------------
// Firebase export structure
// --------------------------------------------------

export const EXPORT_FILES = Object.freeze({
  metadata: "firebase-export-metadata.json",

  authAccounts: path.join(
    "auth_export",
    "accounts.json",
  ),

  authConfig: path.join(
    "auth_export",
    "config.json",
  ),

  firestoreMetadata: path.join(
    "firestore_export",
    "firestore_export.overall_export_metadata",
  ),
});

// --------------------------------------------------
// Firebase CLI
// --------------------------------------------------

export const FIREBASE_CLI_PATH = path.join(
  PROJECT_ROOT,
  "node_modules",
  "firebase-tools",
  "lib",
  "bin",
  "firebase.js",
);

const configuredPath = process.env.SHANGRI_LA_EMULATOR_CONFIG ?? "firebase.json";
export const FIREBASE_CONFIG_PATH = path.resolve(PROJECT_ROOT, configuredPath);
const relativeConfig = path.relative(PROJECT_ROOT, FIREBASE_CONFIG_PATH);
if (!relativeConfig || relativeConfig === ".." ||
    relativeConfig.startsWith(`..${path.sep}`) || path.isAbsolute(relativeConfig)) {
  throw new Error("The emulator configuration must be inside this worktree.");
}

// --------------------------------------------------
// Operational settings
// --------------------------------------------------

export const EMULATOR_SETTINGS = Object.freeze({
  connectionTimeoutMs: 2_000,
  startupTimeoutMs: 120_000,
  shutdownTimeoutMs: 120_000,
  backupTimeoutMs: 120_000,
  pollingIntervalMs: 500,
});