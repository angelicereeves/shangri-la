import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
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
      name: "growthRecordRevisions",
      readable: true,
      kinds: ["skill-assessment-revision"],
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
