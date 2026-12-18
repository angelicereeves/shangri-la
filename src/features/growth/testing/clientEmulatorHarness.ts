import { randomUUID } from "node:crypto";

import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";

import {
  initializeApp,
  deleteApp,
  type App,
} from "firebase-admin/app";

import {
  getFirestore,
  type Firestore as AdminFirestore,
} from "firebase-admin/firestore";

import {
  Firestore as ClientFirestore,
} from "firebase/firestore";

import { readFileSync } from "node:fs";

/* =========================================================
   Isolated integration environment
========================================================= */

export const GROWTH_CLIENT_EMULATOR_ENABLED =
  process.env.GROWTH_CLIENT_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la-growth-client";

const HOST = "127.0.0.1";

const PORT = 8185;

const EMULATOR_HOST = `${HOST}:${PORT}`;

const USER_PREFIX = "growth-client-test-";

/* =========================================================
   Harness contract
========================================================= */

export interface GrowthClientEmulatorHarness {
  readonly database: AdminFirestore;

  createUser(): string;

  authenticatedDatabase(
    userId: string,
  ): ClientFirestore;

  unauthenticatedDatabase(): ClientFirestore;

  cleanup(): Promise<void>;

  close(): Promise<void>;
}

/* =========================================================
   Environment safety
========================================================= */

function assertSafeEnvironment(): void {
  if (!GROWTH_CLIENT_EMULATOR_ENABLED) {
    throw new Error(
      "Growth client emulator tests are disabled.",
    );
  }

  if (
    process.env.FIRESTORE_EMULATOR_HOST !==
    EMULATOR_HOST
  ) {
    throw new Error(
      `Growth client tests require ${EMULATOR_HOST}.`,
    );
  }
}

function assertTestUser(userId: string): void {
  if (!userId.startsWith(USER_PREFIX)) {
    throw new Error(
      "Unsafe Growth client test user.",
    );
  }
}

/* =========================================================
   Firebase compatibility adapter
========================================================= */

/**
 * Rules-unit-testing returns a compatibility Firestore
 * instance. Preserve its configured modular delegate,
 * including emulator settings and authentication.
 */
function unwrapClientFirestore(
  firestore: unknown,
): ClientFirestore {
  if (
    typeof firestore !== "object" ||
    firestore === null ||
    !("_delegate" in firestore)
  ) {
    throw new Error(
      "Expected a Firebase compatibility Firestore instance.",
    );
  }

  const delegate = firestore._delegate;

  if (!(delegate instanceof ClientFirestore)) {
    throw new Error(
      "Invalid modular Firestore delegate.",
    );
  }

  return delegate;
}

/* =========================================================
   Harness initialization
========================================================= */

export async function createGrowthClientEmulatorHarness():
  Promise<GrowthClientEmulatorHarness> {
  assertSafeEnvironment();

  let environment:
    RulesTestEnvironment | undefined;

  let app: App | undefined;

  try {
    environment = await initializeTestEnvironment({
      projectId: PROJECT_ID,

      firestore: {
        host: HOST,
        port: PORT,

        rules: readFileSync(
          "firestore.rules",
          "utf8",
        ),
      },
    });

    app = initializeApp(
      { projectId: PROJECT_ID },
      `growth-client-integration-${randomUUID()}`,
    );

    const database = getFirestore(app);

    const testEnvironment = environment;

    const adminApp = app;

    const users = new Set<string>();

    let closed = false;

    function assertOpen(): void {
      assertSafeEnvironment();

      if (closed) {
        throw new Error(
          "Growth client emulator harness is closed.",
        );
      }

      if (
        adminApp.options.projectId !== PROJECT_ID
      ) {
        throw new Error(
          "Unsafe Growth client emulator project.",
        );
      }
    }

    async function cleanup(): Promise<void> {
      assertOpen();

      for (const userId of users) {
        assertTestUser(userId);

        await database.recursiveDelete(
          database.collection("users").doc(userId),
        );

        users.delete(userId);
      }
    }

    return {
      database,

      createUser(): string {
        assertOpen();

        const userId =
          `${USER_PREFIX}${randomUUID()}`;

        users.add(userId);

        return userId;
      },

      authenticatedDatabase(
        userId: string,
      ): ClientFirestore {
        assertOpen();

        assertTestUser(userId);

        if (!users.has(userId)) {
          throw new Error(
            "Unregistered Growth client test user.",
          );
        }

        const firestore = testEnvironment
          .authenticatedContext(userId)
          .firestore();

        return unwrapClientFirestore(firestore);
      },

      unauthenticatedDatabase():
        ClientFirestore {
        assertOpen();

        const firestore = testEnvironment
          .unauthenticatedContext()
          .firestore();

        return unwrapClientFirestore(firestore);
      },

      cleanup,

      async close(): Promise<void> {
        if (closed) {
          return;
        }

        try {
          await cleanup();
        } finally {
          closed = true;

          try {
            await testEnvironment.cleanup();
          } finally {
            await deleteApp(adminApp);
          }
        }
      },
    };
  } catch (error) {
    try {
      if (environment) {
        await environment.cleanup();
      }
    } finally {
      if (app) {
        await deleteApp(app);
      }
    }

    throw error;
  }
}
