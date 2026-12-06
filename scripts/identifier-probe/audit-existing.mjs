import assert from "node:assert/strict";

import {
  initializeApp,
  deleteApp,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const PROJECT_ID = "demo-shangri-la";
const AUTH_HOST = "127.0.0.1:9099";
const FIRESTORE_HOST = "127.0.0.1:8085";

function requireEnvironment(name, expected) {
  const existing = process.env[name];

  if (existing !== undefined && existing !== expected) {
    throw new Error(
      `Unexpected environment setting: ${name}`,
    );
  }

  process.env[name] = expected;
}

assert.ok(PROJECT_ID.startsWith("demo-"));

requireEnvironment(
  "FIREBASE_AUTH_EMULATOR_HOST",
  AUTH_HOST,
);

requireEnvironment(
  "FIRESTORE_EMULATOR_HOST",
  FIRESTORE_HOST,
);

requireEnvironment(
  "GCLOUD_PROJECT",
  PROJECT_ID,
);

requireEnvironment(
  "GOOGLE_CLOUD_PROJECT",
  PROJECT_ID,
);

const app = initializeApp(
  { projectId: PROJECT_ID },
  "identifier-compatibility-audit",
);

const auth = getAuth(app);
const db = getFirestore(app);

const results = new Map();
const violations = [];

function getCategory(category) {
  if (!results.has(category)) {
    results.set(category, {
      examined: 0,
      compatible: 0,
      incompatible: 0,
      maximumLength: 0,
    });
  }

  return results.get(category);
}

function identifierIssues(value, maximumLength) {
  if (typeof value !== "string") {
    return ["Not a string"];
  }

  const issues = [];

  if (value.length === 0) {
    issues.push("Empty identifier");
  }

  if (value.length > maximumLength) {
    issues.push("Maximum length exceeded");
  }

  if (value.trim().length === 0) {
    issues.push("Whitespace-only identifier");
  }

  if (value.includes("/")) {
    issues.push("Path separator");
  }

  if (value === "." || value === "..") {
    issues.push("Reserved path identifier");
  }

  if (/^__.*__$/su.test(value)) {
    issues.push("Reserved identifier pattern");
  }

  for (const character of value) {
    const codePoint = character.codePointAt(0);

    if (
      codePoint <= 0x1f ||
      (codePoint >= 0x7f && codePoint <= 0x9f)
    ) {
      issues.push("Control character");
      break;
    }
  }

  if (!value.isWellFormed()) {
    issues.push("Malformed Unicode");
  }

  return issues;
}

function inspectIdentifier(
  category,
  value,
  maximumLength,
  location,
) {
  const statistics = getCategory(category);

  statistics.examined += 1;

  if (typeof value === "string") {
    statistics.maximumLength = Math.max(
      statistics.maximumLength,
      value.length,
    );
  }

  const issues = identifierIssues(
    value,
    maximumLength,
  );

  if (issues.length === 0) {
    statistics.compatible += 1;
    return;
  }

  statistics.incompatible += 1;

  for (const issue of issues) {
    violations.push({
      category,
      location,
      issue,
    });
  }
}

function inspectInvariant(
  category,
  location,
  condition,
  issue,
) {
  const statistics = getCategory(category);

  statistics.examined += 1;

  if (condition) {
    statistics.compatible += 1;
    return;
  }

  statistics.incompatible += 1;

  violations.push({
    category,
    location,
    issue,
  });
}

function validDateKey(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(
    `${value}T00:00:00.000Z`,
  );

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

async function getAuthenticationUsers() {
  const users = new Set();

  let pageToken;

  do {
    const page = await auth.listUsers(
      1000,
      pageToken,
    );

    for (const user of page.users) {
      users.add(user.uid);

      inspectIdentifier(
        "Authentication UID",
        user.uid,
        128,
        `Authentication user #${users.size}`,
      );
    }

    pageToken = page.pageToken;
  } while (pageToken);

  return users;
}

async function inspectCollection(
  userReference,
  collectionName,
  accountNumber,
) {
  const snapshot = await userReference
    .collection(collectionName)
    .get();

  let documentNumber = 0;

  for (const document of snapshot.docs) {
    documentNumber += 1;

    const location =
      `Account #${accountNumber}, ` +
      `${collectionName} #${documentNumber}`;

    const data = document.data();

    const isRecord =
      collectionName === "habitRecords";

    const maximumLength = isRecord ? 161 : 150;

    inspectIdentifier(
      `${collectionName}: document ID`,
      document.id,
      maximumLength,
      location,
    );

    if (collectionName === "habitMetadata") {
      inspectInvariant(
        "Metadata identity",
        location,
        document.id === "consistency",
        "Unexpected metadata document ID",
      );

      continue;
    }

    inspectIdentifier(
      `${collectionName}: stored ID`,
      data.id,
      maximumLength,
      location,
    );

    inspectIdentifier(
      `${collectionName}: user ID`,
      data.userId,
      128,
      location,
    );

    inspectInvariant(
      "Document identity",
      location,
      data.id === document.id,
      "Stored ID differs from document ID",
    );

    inspectInvariant(
      "Document ownership",
      location,
      data.userId === userReference.id,
      "Stored user ID differs from account ID",
    );

    if (collectionName === "habits") {
      inspectIdentifier(
        "Current revision ID",
        data.currentRevisionId,
        150,
        location,
      );
    }

    if (
      collectionName === "habitRevisions" ||
      collectionName === "habitRecords" ||
      collectionName === "habitDeletionLocks"
    ) {
      inspectIdentifier(
        `${collectionName}: habit ID`,
        data.habitId,
        150,
        location,
      );
    }

    if (isRecord) {
      inspectIdentifier(
        "Record revision ID",
        data.habitRevisionId,
        150,
        location,
      );

      inspectInvariant(
        "Record calendar date",
        location,
        validDateKey(data.dateKey),
        "Invalid record calendar date",
      );

      inspectInvariant(
        "Deterministic record identity",
        location,
        typeof data.habitId === "string" &&
          validDateKey(data.dateKey) &&
          document.id ===
            `${data.habitId}_${data.dateKey}`,
        "Record ID differs from habit and date",
      );
    }

    if (collectionName === "habitDeletionLocks") {
      inspectIdentifier(
        "Deletion operation ID",
        data.operationId,
        150,
        location,
      );

      inspectInvariant(
        "Deletion lock identity",
        location,
        document.id === data.habitId,
        "Lock ID differs from habit ID",
      );
    }
  }

  return snapshot.size;
}

async function run() {
  console.log(
    "SHANGRI-LA IDENTIFIER COMPATIBILITY AUDIT",
  );

  console.log(`Project: ${PROJECT_ID}`);
  console.log(`Auth: ${AUTH_HOST}`);
  console.log(`Firestore: ${FIRESTORE_HOST}`);

  const authUsers =
    await getAuthenticationUsers();

  const userReferences = await db
    .collection("users")
    .listDocuments();

  const userIds = new Set([
    ...authUsers,
    ...userReferences.map(
      (reference) => reference.id,
    ),
  ]);

  const collectionNames = [
    "habits",
    "habitRevisions",
    "habitRecords",
    "habitDeletionLocks",
    "habitMetadata",
  ];

  const collectionCounts = Object.fromEntries(
    collectionNames.map(
      (name) => [name, 0],
    ),
  );

  let accountNumber = 0;

  for (const uid of userIds) {
    accountNumber += 1;

    inspectIdentifier(
      "Account document path ID",
      uid,
      128,
      `Account #${accountNumber}`,
    );

    const userReference = db
      .collection("users")
      .doc(uid);

    for (const collectionName of collectionNames) {
      collectionCounts[collectionName] +=
        await inspectCollection(
          userReference,
          collectionName,
          accountNumber,
        );
    }
  }

  console.log("\n=== DATASET INVENTORY ===\n");

  console.log(
    `Authentication users: ${authUsers.size}`,
  );

  console.log(
    `Account paths examined: ${userIds.size}`,
  );

  console.table(collectionCounts);

  console.log("\n=== VALIDATION RESULTS ===\n");

  console.table(
    Array.from(
      results,
      ([category, statistics]) => ({
        category,
        ...statistics,
      }),
    ),
  );

  console.log("\n=== COMPATIBILITY VIOLATIONS ===\n");

  if (violations.length === 0) {
    console.log(
      "No identifier compatibility violations detected.",
    );
  } else {
    console.table(violations);
    process.exitCode = 1;
  }

  console.log(
    `Total violations: ${violations.length}`,
  );

  if (
    authUsers.size === 0 ||
    collectionCounts.habits === 0
  ) {
    console.warn(
      "Insufficient populated data to establish compatibility.",
    );

    process.exitCode = 1;
  }

  console.log("\nRead-only audit completed.");
}

try {
  await run();
} finally {
  await deleteApp(app);
}