import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";

import {
  doc,
  setDoc,
} from "firebase/firestore";

const PROJECT_ID =
  "demo-shangri-la-identifier-probe";

const HOST = "127.0.0.1";
const PORT = 8185;

assert.ok(PROJECT_ID.startsWith("demo-"));
assert.equal(HOST, "127.0.0.1");
assert.notEqual(PORT, 8085);

const environment =
  await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: HOST,
      port: PORT,
    },
  });

const context =
  environment.authenticatedContext(
    "identifier-probe-user",
  );

const db = context.firestore();

async function probe(
  collectionName,
  value,
  expectedLength = 0,
) {
  const reference = doc(
    db,
    collectionName,
    randomUUID(),
  );

  try {
    await setDoc(reference, {
      value,
      expectedLength,
    });

    return true;
  } catch (error) {
    if (
      error?.code === "permission-denied" ||
      error?.code === "firestore/permission-denied"
    ) {
      return false;
    }

    throw error;
  }
}

function getLengths(value) {
  return {
    utf16: value.length,
    codePoints: Array.from(value).length,
    utf8: Buffer.byteLength(value, "utf8"),
  };
}

async function verifyLengthBehavior() {
  console.log("\n=== P-001: STRING LENGTH ===\n");

  const cases = [
    ["ASCII", "abc"],
    ["Accented", "é"],
    ["Decomposed accent", "e\u0301"],
    ["CJK", "習慣"],
    ["Emoji", "🌱"],
    ["Mixed", "aé🌱"],
    ["Emoji sequence", "👩‍💻"],
    ["Flag", "🇦🇱"],
    ["ASCII boundary", "a".repeat(150)],
    ["Emoji boundary", "🌱".repeat(150)],
  ];

  const results = [];

  for (const [label, value] of cases) {
    const lengths = getLengths(value);

    const candidates = [
      ...new Set(Object.values(lengths)),
    ];

    const accepted = [];

    for (const length of candidates) {
      if (
        await probe(
          "lengthProbes",
          value,
          length,
        )
      ) {
        accepted.push(length);
      }
    }

    results.push({
      label,
      UTF16: lengths.utf16,
      CodePoints: lengths.codePoints,
      UTF8: lengths.utf8,
      Firestore: accepted.join(", ") || "NONE",
    });
  }

  console.table(results);
}

async function verifyMaximumLength() {
  console.log(
    "\n=== P-002: MAXIMUM LENGTH ===\n",
  );

  const cases = [
    ["ASCII 149", "a".repeat(149)],
    ["ASCII 150", "a".repeat(150)],
    ["ASCII 151", "a".repeat(151)],

    ["Accented 75", "é".repeat(75)],
    ["Accented 150", "é".repeat(150)],
    ["Accented 151", "é".repeat(151)],

    ["CJK 50", "習".repeat(50)],
    ["CJK 150", "習".repeat(150)],
    ["CJK 151", "習".repeat(151)],

    ["Emoji 37", "🌱".repeat(37)],
    ["Emoji 38", "🌱".repeat(38)],
    ["Emoji 75", "🌱".repeat(75)],
    ["Emoji 76", "🌱".repeat(76)],
    ["Emoji 150", "🌱".repeat(150)],
    ["Emoji 151", "🌱".repeat(151)],
  ];

  const results = [];

  for (const [label, value] of cases) {
    const lengths = getLengths(value);

    results.push({
      label,
      UTF16: lengths.utf16,
      CodePoints: lengths.codePoints,
      UTF8: lengths.utf8,
      Accepted: await probe(
        "maximumLengthProbes",
        value,
      ),
    });
  }

  console.table(results);
}

async function verifyWhitespaceBehavior() {
  console.log(
    "\n=== P-003: WHITESPACE ===\n",
  );

  const cases = [
    ["Empty", ""],
    ["ASCII space", " "],
    ["Tab", "\t"],
    ["Newline", "\n"],
    ["Carriage return", "\r"],
    ["Vertical tab", "\v"],
    ["Form feed", "\f"],
    ["Non-breaking space", "\u00A0"],
    ["Ogham space", "\u1680"],
    ["En quad", "\u2000"],
    ["Em space", "\u2003"],
    ["Thin space", "\u2009"],
    ["Line separator", "\u2028"],
    ["Paragraph separator", "\u2029"],
    ["Narrow NBSP", "\u202F"],
    ["Mathematical space", "\u205F"],
    ["Ideographic space", "\u3000"],
    ["Byte order mark", "\uFEFF"],
    ["Next line", "\u0085"],
    ["Zero-width space", "\u200B"],
    ["Mixed whitespace", " \t\u00A0\u2003"],
    ["Standard ID", "habit-001"],
    ["Embedded space", "habit 001"],
    ["Surrounding spaces", " habit-001 "],
    ["Accented ID", "shëndet"],
    ["Emoji ID", "habit-🌱"],
  ];

  const results = [];

  for (const [label, value] of cases) {
    results.push({
      label,
      JavaScriptTrim:
        value.trim().length > 0,

      ExistingRegex:
        await probe(
          "existingRegexProbes",
          value,
        ),

      BasicWhitespace:
        await probe(
          "whitespaceProbes",
          value,
        ),

      UnicodeWhitespace:
        await probe(
          "unicodeWhitespaceProbes",
          value,
        ),
    });
  }

  console.table(results);
}

async function verifyControlCharacters() {
  console.log(
    "\n=== P-004: CONTROL CHARACTERS ===\n",
  );

  const cases = [
    ["Standard ID", "habit-001"],
    ["Embedded space", "habit 001"],
    ["Null", "habit\u0000"],
    ["Start of heading", "habit\u0001"],
    ["Tab", "habit\t001"],
    ["Newline", "habit\n001"],
    ["Carriage return", "habit\r001"],
    ["Escape", "habit\u001B"],
    ["Unit separator", "habit\u001F"],
    ["DEL", "habit\u007F"],
    ["C1 start", "habit\u0080"],
    ["Next line", "habit\u0085"],
    ["C1 end", "habit\u009F"],
    ["Non-breaking space", "habit\u00A0"],
    ["Zero-width space", "habit\u200B"],
    ["Zero-width joiner", "habit\u200D"],
    ["Emoji", "habit-🌱"],
  ];

  const results = [];

  for (const [label, value] of cases) {
    results.push({
      label,

      ExistingRegex:
        await probe(
          "existingRegexProbes",
          value,
        ),

      ControlProtection:
        await probe(
          "controlCharacterProbes",
          value,
        ),
    });
  }

  console.table(results);
}

async function verifyReservedIdentifiers() {
  console.log(
    "\n=== P-005: RESERVED IDENTIFIERS ===\n",
  );

  const cases = [
    ".",
    "..",
    "...",
    ".habit",
    "habit.",
    "habit..revision",
    "__",
    "___",
    "____",
    "__reserved__",
    "__name__",
    "__id123__",
    "__habit",
    "habit__",
    "_habit_",
    "habit-001",
  ];

  const results = [];

  for (const value of cases) {
    results.push({
      Identifier: value,

      Accepted:
        await probe(
          "reservedIdentifierProbes",
          value,
        ),
    });
  }

  console.table(results);
}

try {
  console.log(
    "SHANGRI-LA IDENTIFIER BEHAVIOR PROBE",
  );

  console.log(`Project: ${PROJECT_ID}`);
  console.log(`Host: ${HOST}:${PORT}`);

  // Positive control: proves that authenticated
  // writes can succeed under the probe rules.

  assert.equal(
    await probe(
      "lengthProbes",
      "abc",
      3,
    ),
    true,
    "Positive control failed.",
  );

  // Negative control: proves that the rule
  // actually evaluates the supplied length.

  assert.equal(
    await probe(
      "lengthProbes",
      "abc",
      4,
    ),
    false,
    "Negative control failed.",
  );

  console.log(
    "\nPositive and negative controls passed.",
  );

  await verifyLengthBehavior();
  await verifyMaximumLength();
  await verifyWhitespaceBehavior();
  await verifyControlCharacters();
  await verifyReservedIdentifiers();

  console.log(
    "\nAll identifier experiments completed.",
  );
} finally {
  await environment.cleanup();
}