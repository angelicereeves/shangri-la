import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";

import {
  collection,
  collectionGroup,
  documentId,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

const port = Number(
  process.env.GROWTH_TEST_FIRESTORE_PORT
);

if (
  !Number.isInteger(port) ||
  port <= 0 ||
  port > 65535 ||
  port === 8085
) {
  throw new Error(
    "An isolated Firestore test port is required."
  );
}

const environment = await initializeTestEnvironment({
  projectId: "demo-shangri-la",
  firestore: {
    host: "127.0.0.1",
    port,
  },
});

const uid = `growth-${randomUUID()}`;

const ownerDb = environment
  .authenticatedContext(uid)
  .firestore();

const outsiderDb = environment
  .authenticatedContext(`outsider-${uid}`)
  .firestore();

const anonymousDb = environment
  .unauthenticatedContext()
  .firestore();

const preferencePath =
  `users/${uid}/preferences/general`;

const onboardingPath =
  `users/${uid}/onboarding/current`;

const preferenceRef = doc(
  ownerDb,
  preferencePath
);

const onboardingRef = doc(
  ownerDb,
  onboardingPath
);

const features = Object.fromEntries([
  "schedule",
  "physical-wellness",
  "mental-wellness",
  "growth",
  "habits",
  "goals",
  "journal",
  "insights",
  "relationship",
  "hydration",
  "sleep",
  "reading",
  "hobbies",
  "job-search",
  "projects",
  "learning",
].map((id) => [id, true]));

const regional = {
  timezone: "UTC",
  locale: "en-US",
  timeFormat: "24-hour",
  measurementSystem: "metric",
  weekStartsOn: "monday",
};

const wellness = {
  hydrationGoalMl: 2000,
  sleepGoalMinutes: 480,
};

const preferences = {
  appearance: {
    theme: "emerald",
    mode: "light",
    reducedMotion: false,
  },
  regional,
  wellness,
  dashboard: Object.fromEntries([
    "showSchedule",
    "showHydration",
    "showMoodCheckIn",
    "showPriorities",
    "showHabits",
    "showGoals",
    "showDailyReflection",
  ].map((id) => [id, true])),
  notifications: {
    enabled: false,
    scheduleReminders: false,
    habitReminders: false,
    hydrationReminders: false,
    journalReminders: false,
    weeklyReviewReminders: false,
  },
  privacy: {
    allowConnectionRequests: false,
  },
  features,
};

const onboarding = {
  version: 1,
  currentStep: "welcome",
  completedSteps: [],
  data: {
    displayName: "Growth QA",
    firstName: "Growth",
    theme: "emerald",
    intentions: ["professional-growth"],
    features,
    regional,
    wellness,
    scheduleStartingOption: "blank",
  },
};

const historical = {
  ...features,
  "professional-growth": true,
  "personal-growth": false,
};

delete historical.growth;

const missingGrowth = { ...features };
delete missingGrowth.growth;

const missingSchedule = { ...features };
delete missingSchedule.schedule;

const organizationTestPaths = new Set();

let passed = 0;

async function allow(label, operation) {
  await assertSucceeds(operation);
  passed++;
  console.log(`PASS: ${label}`);
}

async function deny(label, operation) {
  await assertFails(operation);
  passed++;
  console.log(`PASS: ${label}`);
}

async function seed(path, data) {
  await environment.withSecurityRulesDisabled(
    async (context) => {
      await setDoc(
        doc(context.firestore(), path),
        data
      );
    }
  );
}

const targets = [
  {
    name: "Preferences",
    path: preferencePath,
    ref: preferenceRef,
    prefix: "features",
    document: (map) => ({
      ...preferences,
      features: map,
      updatedAt: serverTimestamp(),
    }),
    unrelated: {
      "appearance.reducedMotion": true,
    },
  },
  {
    name: "Onboarding",
    path: onboardingPath,
    ref: onboardingRef,
    prefix: "data.features",
    document: (map) => ({
      ...onboarding,
      data: {
        ...onboarding.data,
        features: map,
      },
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
    unrelated: {
      "data.displayName": "Updated Growth QA",
    },
  },
];

try {
  for (const target of targets) {
    const {
      name,
      path,
      ref,
      prefix,
    } = target;

    console.log(`\n===== ${name.toUpperCase()} =====`);

    const field = (key) => `${prefix}.${key}`;

    const patch = (data) => updateDoc(ref, {
      ...data,
      updatedAt: serverTimestamp(),
    });

    // Canonical creation.

    for (const [label, map] of [
      ["historical creation", historical],
      ["missing Growth", missingGrowth],
      ["missing unrelated feature", missingSchedule],
      ["invalid Growth type", { ...features, growth: "true" }],
      ["unknown feature", { ...features, unknown: true }],
      ["mixed creation", { ...features, "personal-growth": true }],
      ["retired Library", { ...features, library: true }],
    ]) {
      await deny(
        `${name}: reject ${label}`,
        setDoc(ref, target.document(map))
      );
    }

    await allow(
      `${name}: canonical creation`,
      setDoc(ref, target.document(features))
    );

    await allow(
      `${name}: disable Growth`,
      patch({ [field("growth")]: false })
    );

    await deny(
      `${name}: remove canonical Growth`,
      patch({ [field("growth")]: deleteField() })
    );

    for (const key of [
      "professional-growth",
      "personal-growth",
      "library",
    ]) {
      await deny(
        `${name}: introduce retired ${key}`,
        patch({ [field(key)]: true })
      );
    }

    await deny(
      `${name}: malformed canonical update`,
      patch({ [field("growth")]: 1 })
    );

    await deny(
      `${name}: remove unrelated feature`,
      patch({ [field("schedule")]: deleteField() })
    );

    // Ownership and authentication.

    for (const [label, database] of [
      ["outsider", outsiderDb],
      ["anonymous", anonymousDb],
    ]) {
      const foreignRef = doc(database, path);

      await deny(
        `${name}: ${label} read`,
        getDoc(foreignRef)
      );

      await deny(
        `${name}: ${label} update`,
        updateDoc(foreignRef, {
          [field("growth")]: true,
          updatedAt: serverTimestamp(),
        })
      );

      await deny(
        `${name}: ${label} delete`,
        deleteDoc(foreignRef)
      );
    }

    // Historical compatibility.

    await seed(
      path,
      target.document(historical)
    );

    await allow(
      `${name}: read historical document`,
      getDoc(ref)
    );

    await allow(
      `${name}: unrelated historical update`,
      patch(target.unrelated)
    );

    await deny(
      `${name}: modify historical value`,
      patch({
        [field("personal-growth")]: true,
      })
    );

    await deny(
      `${name}: remove historical value before canonicalization`,
      patch({
        [field("professional-growth")]: deleteField(),
      })
    );

    await allow(
      `${name}: introduce canonical Growth`,
      patch({ [field("growth")]: false })
    );

    await deny(
      `${name}: remove canonical Growth from mixed map`,
      patch({ [field("growth")]: deleteField() })
    );

    await deny(
      `${name}: modify retained historical value`,
      patch({
        [field("professional-growth")]: false,
      })
    );

    await allow(
      `${name}: remove historical identifiers`,
      patch({
        [field("professional-growth")]: deleteField(),
        [field("personal-growth")]: deleteField(),
      })
    );

    const snapshot = await getDoc(ref);

    const stored = prefix
      .split(".")
      .reduce(
        (value, key) => value[key],
        snapshot.data()
      );

    assert.deepEqual(stored, {
      ...features,
      growth: false,
    });

    passed++;
    console.log(
      `PASS: ${name}: canonical storage verified`
    );

    await deny(
      `${name}: reintroduce removed historical identifier`,
      patch({
        [field("professional-growth")]: true,
      })
    );

    await allow(
      `${name}: re-enable canonical Growth`,
      patch({ [field("growth")]: true })
    );

    // Partial historical maps remain compatible.

    for (const map of [
      missingGrowth,
      {
        ...missingGrowth,
        "professional-growth": false,
      },
      {
        ...missingGrowth,
        "personal-growth": false,
      },
    ]) {
      await seed(path, target.document(map));

      await allow(
        `${name}: update partial historical map`,
        patch(target.unrelated)
      );

      await allow(
        `${name}: canonicalize partial historical map`,
        patch({ [field("growth")]: true })
      );
    }

    // Retired Library compatibility.

    await seed(path, target.document({
      ...historical,
      library: true,
    }));

    await allow(
      `${name}: retain historical Library`,
      patch(target.unrelated)
    );

    await deny(
      `${name}: modify historical Library`,
      patch({ [field("library")]: false })
    );

    await allow(
      `${name}: remove historical Library`,
      patch({ [field("library")]: deleteField() })
    );
  }

  console.log("\n===== ORGANIZATION COLLECTIONS =====");

  const organizationCollections = [
    {
      name: "growthPaths",
      readable: true,
      kinds: ["path"],
    },
    {
      name: "growthPathSteps",
      readable: true,
      kinds: ["path-step"],
    },
    {
      name: "growthPathEvents",
      readable: true,
      kinds: ["path-event"],
    },
    {
      name: "growthInterests",
      readable: true,
      kinds: ["interest"],
    },
    {
      name: "growthDevelopmentAreas",
      readable: true,
      kinds: ["development-area"],
    },
    {
      name: "growthDomains",
      readable: true,
      kinds: ["domain"],
    },
    {
      name: "growthCategories",
      readable: true,
      kinds: ["category", "subcategory"],
    },
    {
      name: "growthTags",
      readable: true,
      kinds: ["tag"],
    },
    {
      name: "growthSkills",
      readable: true,
      kinds: ["skill"],
    },
    {
      name: "growthSkillAssessments",
      readable: true,
      kinds: ["assessment"],
    },
    {
      name: "growthLearningItems",
      readable: true,
      kinds: ["learning-item"],
    },
    {
      name: "growthLearningUnits",
      readable: true,
      kinds: ["learning-unit"],
    },
    {
      name: "growthLearningProgressEvents",
      readable: true,
      kinds: ["learning-progress-event"],
    },
    {
      name: "growthPracticeSessions",
      readable: true,
      kinds: ["practice-session"],
    },
    {
      name: "growthRecordRevisions",
      readable: true,
      kinds: [
        "skill-assessment-revision",
        "practice-session-revision",
      ],
    },
    {
      name: "growthFutureUnimplemented",
      readable: false,
      kinds: ["future-record"],
    },
    {
      name: "growthMetadata",
      readable: false,
      kinds: ["skillGraph"],
    },
    {
      name: "growthUniqueKeys",
      readable: false,
      kinds: ["reservation"],
    },
    {
      name: "growthOperationReceipts",
      readable: false,
      kinds: ["receipt"],
    },
  ];

  for (const target of organizationCollections) {
    const collectionPath = `users/${uid}/${target.name}`;

    for (const kind of target.kinds) {
      const id =
        kind === "skillGraph"
          ? "skillGraph"
          : `test-${kind}`;
      const path = `${collectionPath}/${id}`;
      const creationPath = `${collectionPath}/new-${kind}`;

      organizationTestPaths.add(path);
      organizationTestPaths.add(creationPath);

      const data = {
        id,
        userId: uid,
        kind,
        name: "Security fixture",
        version: 1,
      };

      await seed(path, data);

      for (const [label, database] of [
        ["owner", ownerDb],
        ["outsider", outsiderDb],
        ["anonymous", anonymousDb],
      ]) {
        const reference = doc(database, path);
        const creationReference = doc(database, creationPath);

        const canRead = target.readable && label === "owner";

        const checkRead = canRead ? allow : deny;

        await checkRead(
          `${target.name}/${kind}: ${label} get`,
          getDoc(reference)
        );

        await deny(
          `${target.name}/${kind}: ${label} create`,
          setDoc(creationReference, {
            ...data,
            id: `new-${kind}`,
          })
        );

        await deny(
          `${target.name}/${kind}: ${label} update`,
          updateDoc(reference, { version: 2 })
        );

        await deny(
          `${target.name}/${kind}: ${label} replace`,
          setDoc(reference, {
            ...data,
            version: 2,
          })
        );

        await deny(
          `${target.name}/${kind}: ${label} delete`,
          deleteDoc(reference)
        );
      }
    }

    for (const [label, database] of [
      ["owner", ownerDb],
      ["outsider", outsiderDb],
      ["anonymous", anonymousDb],
    ]) {
      const canList = target.readable && label === "owner";

      const checkList = canList ? allow : deny;

      await checkList(
        `${target.name}: ${label} list`,
        getDocs(collection(database, collectionPath))
      );
    }
  }


  /* =========================================================
     Scoped Learning and Practice queries
  ========================================================= */

  console.log("\n===== SCOPED GROWTH QUERIES =====");

  const scopedTargets = [
    {
      name: "growthLearningUnits",
      constraints: [
        ["learningItemId", "learning-item-001"],
      ],
    },
    {
      name: "growthLearningProgressEvents",
      constraints: [
        ["entityId", "learning-item-001"],
      ],
    },
    {
      name: "growthRecordRevisions",
      constraints: [
        ["entityType", "practice-session"],
        ["entityId", "practice-session-001"],
      ],
    },
  ];

  for (const target of scopedTargets) {
    const collectionPath =
      `users/${uid}/${target.name}`;

    const matchingPath =
      `${collectionPath}/scoped-matching`;

    const unrelatedPath =
      `${collectionPath}/scoped-unrelated`;

    organizationTestPaths.add(matchingPath);
    organizationTestPaths.add(unrelatedPath);

    const fields = Object.fromEntries(
      target.constraints
    );

    await seed(matchingPath, {
      id: "scoped-matching",
      userId: uid,
      ...fields,
    });

    await seed(unrelatedPath, {
      id: "scoped-unrelated",
      userId: uid,
      ...fields,
      [target.constraints.at(-1)[0]]:
        "unrelated-entity",
    });

    const scopedQuery = (database) => query(
      collection(database, collectionPath),
      ...target.constraints.map(
        ([field, value]) => where(field, "==", value)
      )
    );

    await allow(
      `${target.name}: owner scoped query`,
      getDocs(scopedQuery(ownerDb))
    );

    const snapshot = await getDocs(
      scopedQuery(ownerDb)
    );

    assert.deepEqual(
      snapshot.docs.map((entry) => entry.id),
      ["scoped-matching"]
    );

    passed++;

    console.log(
      `PASS: ${target.name}: scoped query results`
    );

    for (const [label, database] of [
      ["outsider", outsiderDb],
      ["anonymous", anonymousDb],
    ]) {
      await deny(
        `${target.name}: ${label} scoped query`,
        getDocs(scopedQuery(database))
      );
    }
  }


  /* =========================================================
     Practice timer singleton permissions
  ========================================================= */

  console.log("\n===== PRACTICE TIMER SINGLETON =====");

  const timerCollectionPath =
    `users/${uid}/growthPracticeTimers`;

  const currentTimerPath =
    `${timerCollectionPath}/current`;

  const noncanonicalTimerPath =
    `${timerCollectionPath}/noncanonical`;

  const missingTimerPath =
    `${timerCollectionPath}/missing`;

  for (const path of [
    currentTimerPath,
    noncanonicalTimerPath,
    missingTimerPath,
  ]) {
    organizationTestPaths.add(path);
  }

  const timerData = {
    id: "current",
    userId: uid,
    timerId: "timer-001",
    status: "running",
    version: 1,
  };

  // A missing current timer must be safely readable.

  await allow(
    "timer: owner get missing current",
    getDoc(doc(ownerDb, currentTimerPath))
  );

  assert.equal(
    (
      await getDoc(doc(ownerDb, currentTimerPath))
    ).exists(),
    false
  );

  passed++;

  console.log(
    "PASS: timer: missing current result verified"
  );

  // Client-side creation must remain prohibited.

  for (const [label, database] of [
    ["owner", ownerDb],
    ["outsider", outsiderDb],
    ["anonymous", anonymousDb],
  ]) {
    await deny(
      `timer: ${label} create current`,
      setDoc(
        doc(database, currentTimerPath),
        timerData
      )
    );
  }

  await seed(currentTimerPath, timerData);

  await seed(noncanonicalTimerPath, {
    ...timerData,
    id: "noncanonical",
  });

  await allow(
    "timer: owner get current",
    getDoc(doc(ownerDb, currentTimerPath))
  );

  assert.deepEqual(
    (
      await getDoc(doc(ownerDb, currentTimerPath))
    ).data(),
    timerData
  );

  passed++;

  console.log(
    "PASS: timer: current contents verified"
  );

  for (const [label, database] of [
    ["owner", ownerDb],
    ["outsider", outsiderDb],
    ["anonymous", anonymousDb],
  ]) {
    const currentRef = doc(
      database,
      currentTimerPath
    );

    const timerCollection = collection(
      database,
      timerCollectionPath
    );

    if (label !== "owner") {
      await deny(
        `timer: ${label} get current`,
        getDoc(currentRef)
      );
    }

    await deny(
      `timer: ${label} get noncanonical`,
      getDoc(
        doc(database, noncanonicalTimerPath)
      )
    );

    await deny(
      `timer: ${label} get missing noncanonical`,
      getDoc(
        doc(database, missingTimerPath)
      )
    );

    await deny(
      `timer: ${label} list`,
      getDocs(timerCollection)
    );

    await deny(
      `timer: ${label} query current by document ID`,
      getDocs(query(
        timerCollection,
        where(documentId(), "==", "current")
      ))
    );

    await deny(
      `timer: ${label} query by owner`,
      getDocs(query(
        timerCollection,
        where("userId", "==", uid)
      ))
    );

    await deny(
      `timer: ${label} create noncanonical`,
      setDoc(
        doc(database, missingTimerPath),
        {
          ...timerData,
          id: "missing",
        }
      )
    );

    for (const [kind, path] of [
      ["current", currentTimerPath],
      ["noncanonical", noncanonicalTimerPath],
    ]) {
      const reference = doc(database, path);

      await deny(
        `timer: ${label} update ${kind}`,
        updateDoc(reference, { version: 2 })
      );

      await deny(
        `timer: ${label} replace ${kind}`,
        setDoc(reference, {
          ...timerData,
          id: reference.id,
          version: 2,
        })
      );

      await deny(
        `timer: ${label} merge ${kind}`,
        setDoc(
          reference,
          { version: 2 },
          { merge: true }
        )
      );

      await deny(
        `timer: ${label} delete ${kind}`,
        deleteDoc(reference)
      );
    }
  }


  /* =========================================================
     Collection-group isolation
  ========================================================= */

  console.log("\n===== COLLECTION GROUP ISOLATION =====");

  const protectedCollections = [
    "growthPaths",
    "growthPathSteps",
    "growthPathEvents",
    "growthInterests",
    "growthDevelopmentAreas",
    "growthLearningItems",
    "growthLearningUnits",
    "growthLearningProgressEvents",
    "growthPracticeSessions",
    "growthPracticeTimers",
    "growthRecordRevisions",
    "growthOperationReceipts",
    "growthUniqueKeys",
    "growthMetadata",
    "growthFutureUnimplemented",
  ];

  for (const name of protectedCollections) {
    for (const [label, database] of [
      ["owner", ownerDb],
      ["outsider", outsiderDb],
      ["anonymous", anonymousDb],
    ]) {
      await deny(
        `${name}: ${label} collection group`,
        getDocs(collectionGroup(database, name))
      );

      await deny(
        `${name}: ${label} filtered collection group`,
        getDocs(query(
          collectionGroup(database, name),
          where("userId", "==", uid)
        ))
      );
    }
  }


  /* =========================================================
     Atomic client write boundaries
  ========================================================= */

  console.log("\n===== ATOMIC CLIENT WRITE BOUNDARIES =====");

  const atomicTargets = [
    ["growthPaths", "test-path"],
    ["growthPathSteps", "test-path-step"],
    ["growthPathEvents", "test-path-event"],
    ["growthInterests", "test-interest"],
    ["growthDevelopmentAreas", "test-development-area"],
    ["growthLearningItems", "test-learning-item"],
    ["growthLearningUnits", "test-learning-unit"],
    [
      "growthLearningProgressEvents",
      "test-learning-progress-event",
    ],
    ["growthPracticeSessions", "test-practice-session"],
    ["growthPracticeTimers", "current"],
    [
      "growthRecordRevisions",
      "test-practice-session-revision",
    ],
  ];

  for (const [name, id] of atomicTargets) {
    const path = `users/${uid}/${name}/${id}`;

    const reference = doc(ownerDb, path);

    const original = await getDoc(reference);

    assert.equal(
      original.exists(),
      true,
      `Missing atomic write fixture: ${path}`
    );

    const originalData = original.data();

    const creationPath =
      `users/${uid}/${name}/atomic-new`;

    organizationTestPaths.add(creationPath);

    const creationRef = doc(
      ownerDb,
      creationPath
    );

    // A denied batch must not partially modify any document.

    const batch = writeBatch(ownerDb);

    batch.update(reference, {
      version: 999,
    });

    batch.set(creationRef, {
      id: "atomic-new",
      userId: uid,
      version: 1,
    });

    await deny(
      `${name}: owner batched update and creation`,
      batch.commit()
    );

    const deleteBatch = writeBatch(ownerDb);

    deleteBatch.delete(reference);

    await deny(
      `${name}: owner batched deletion`,
      deleteBatch.commit()
    );

    // The owner can read these records but cannot mutate
    // them through a client-side transaction.

    let transactionReadCompleted = false;

    await deny(
      `${name}: owner transactional update`,
      runTransaction(ownerDb, async (transaction) => {
        const snapshot = await transaction.get(
          reference
        );

        assert.equal(snapshot.exists(), true);

        transactionReadCompleted = true;

        transaction.update(reference, {
          version: 999,
        });
      })
    );

    assert.equal(
      transactionReadCompleted,
      true,
      "Transaction must reach its write boundary."
    );

    passed++;

    console.log(
      `PASS: ${name}: transaction read boundary verified`
    );

    await deny(
      `${name}: owner transactional deletion`,
      runTransaction(ownerDb, async (transaction) => {
        await transaction.get(reference);
        transaction.delete(reference);
      })
    );

    // Verify that denied operations left storage unchanged.

    await environment.withSecurityRulesDisabled(
      async (context) => {
        const database = context.firestore();

        const stored = await getDoc(
          doc(database, path)
        );

        const created = await getDoc(
          doc(database, creationPath)
        );

        assert.equal(stored.exists(), true);
        assert.deepEqual(stored.data(), originalData);
        assert.equal(created.exists(), false);
      }
    );

    passed++;

    console.log(
      `PASS: ${name}: denied writes preserved storage`
    );
  }

  console.log(
    `\nGrowth security assertions passed: ${passed}`
  );
} finally {
  try {
    await environment.withSecurityRulesDisabled(
      async (context) => {
        const database = context.firestore();

        await Promise.all([
          deleteDoc(doc(database, preferencePath)),
          deleteDoc(doc(database, onboardingPath)),
          ...Array.from(
            organizationTestPaths,
            (path) => deleteDoc(doc(database, path))
          ),
        ]);
      }
    );
  } finally {
    await environment.cleanup();
  }
}
