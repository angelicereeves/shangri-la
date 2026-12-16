import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { randomUUID } from "node:crypto";

import {
  deleteApp,
  getApps,
} from "firebase-admin/app";

import type {
  Auth,
} from "firebase-admin/auth";

import type {
  Firestore,
} from "firebase-admin/firestore";

import type {
  GrowthOrganizationOperation,
} from "@/types/growth/organizationOperations";

vi.mock("server-only", () => ({}));

import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import { COLLECTIONS } from "@/config/database";

import type {
  GrowthSkillOperation,
} from "@/lib/validation/growth/skillMutations";

import { POST } from "./route";

const ENABLED =
  process.env.GROWTH_API_EMULATOR_TESTS === "1";

const PROJECT_ID = "demo-shangri-la";
const AUTH_HOST = "127.0.0.1:9099";
const FIRESTORE_HOST = "127.0.0.1:8085";
const USER_PREFIX = "growth-api-test-";

const COLLECTION_NAMES = [
  COLLECTIONS.GROWTH_SKILLS,
  COLLECTIONS.GROWTH_SKILL_ASSESSMENTS,
  COLLECTIONS.GROWTH_RECORD_REVISIONS,
  COLLECTIONS.GROWTH_DOMAINS,
  COLLECTIONS.GROWTH_CATEGORIES,
  COLLECTIONS.GROWTH_TAGS,
  COLLECTIONS.GROWTH_UNIQUE_KEYS,
  COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
] as const;

const describeEmulator =
  ENABLED ? describe : describe.skip;

interface TestUser {
  readonly userId: string;
  readonly token: string;
}

interface MutationResult {
  readonly entityId: string;
  readonly version: number;
  readonly changed: boolean;
}

describeEmulator(
  "Authenticated Growth mutation API integration",
  () => {
    let auth: Auth;
    let database: Firestore;
    let configured = false;

    const testUsers = new Set<string>();

    function assertSafeEnvironment() {
      if (
        !configured ||
        process.env.NODE_ENV === "production" ||
        process.env.FIREBASE_AUTH_EMULATOR_HOST !== AUTH_HOST ||
        process.env.FIRESTORE_EMULATOR_HOST !== FIRESTORE_HOST ||
        process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID !== PROJECT_ID
      ) {
        throw new Error(
          "Unsafe Growth API emulator environment.",
        );
      }

      if (
        getApps().some(
          (app) => app.options.projectId !== PROJECT_ID,
        )
      ) {
        throw new Error(
          "Unexpected Firebase Admin project.",
        );
      }
    }

    beforeAll(() => {
      if (
        process.env.NODE_ENV === "production" ||
        process.env.FIREBASE_AUTH_EMULATOR_HOST !== AUTH_HOST ||
        process.env.FIRESTORE_EMULATOR_HOST !== FIRESTORE_HOST ||
        process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID !== PROJECT_ID ||
        getApps().length !== 0
      ) {
        throw new Error(
          "Explicit isolated emulator configuration is required.",
        );
      }

      configured = true;

      assertSafeEnvironment();

      auth = getFirebaseAdminAuth();
      database = getFirebaseAdminFirestore();

      assertSafeEnvironment();
    });

    afterEach(async () => {
      if (!configured || !auth || !database) {
        return;
      }

      assertSafeEnvironment();

      for (const userId of testUsers) {
        if (!userId.startsWith(USER_PREFIX)) {
          throw new Error(
            "Unsafe test user cleanup identifier.",
          );
        }

        for (const collectionName of COLLECTION_NAMES) {
          const snapshot = await database
            .collection(COLLECTIONS.USERS)
            .doc(userId)
            .collection(collectionName)
            .get();

          if (!snapshot.empty) {
            const batch = database.batch();

            for (const document of snapshot.docs) {
              batch.delete(document.ref);
            }

            await batch.commit();
          }
        }

        await auth.deleteUser(userId);

        testUsers.delete(userId);
      }
    }, 30000);

    afterAll(async () => {
      if (!configured) {
        return;
      }

      assertSafeEnvironment();

      for (const app of getApps()) {
        await deleteApp(app);
      }
    });

    async function createUser(): Promise<TestUser> {
      assertSafeEnvironment();

      const userId =
        `${USER_PREFIX}${randomUUID()}`;

      const email =
        `${userId}@example.test`;

      const password =
        `Test-${randomUUID()}!`;

      await auth.createUser({
        uid: userId,
        email,
        password,
        emailVerified: true,
      });

      testUsers.add(userId);

      const response = await fetch(
        `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email,
            password,
            returnSecureToken: true,
          }),
        },
      );

      expect(response.status).toBe(200);

      const body = await response.json();

      expect(body.localId).toBe(userId);

      expect(typeof body.idToken)
        .toBe("string");

      return {
        userId,
        token: body.idToken,
      };
    }

    function collection(
      userId: string,
      collectionName: typeof COLLECTION_NAMES[number],
    ) {
      assertSafeEnvironment();

      return database
        .collection(COLLECTIONS.USERS)
        .doc(userId)
        .collection(collectionName);
    }

    async function readState(userId: string) {
      const snapshots = await Promise.all(
        COLLECTION_NAMES.map((name) =>
          collection(userId, name).get(),
        ),
      );

      return snapshots
        .flatMap((snapshot) =>
          snapshot.docs.map((document) => ({
            path: document.ref.path,
            data: document.data(),
          })),
        )
        .sort((a, b) =>
          a.path.localeCompare(b.path),
        );
    }

    function execute(
      token: string | undefined,
      operationType:
        | GrowthOrganizationOperation
        | GrowthSkillOperation,
      payload: unknown,
      operationId = randomUUID(),
    ) {
      assertSafeEnvironment();

      const headers = new Headers({
        "Content-Type": "application/json",
      });

      if (token !== undefined) {
        headers.set(
          "Authorization",
          `Bearer ${token}`,
        );
      }

      return POST(
        new Request(
          "http://localhost/api/growth/mutations",
          {
            method: "POST",
            headers,
            body: JSON.stringify({
              operationId,
              operationType,
              payload,
            }),
          },
        ),
      );
    }

    function createDomain(
      token: string | undefined,
      name = "Professional development",
      operationId = randomUUID(),
    ) {
      return execute(
        token,
        "organization.createDomain",
        {
          name,
          order: 0,
        },
        operationId,
      );
    }

    async function expectSuccess(
      response: Response,
    ): Promise<MutationResult> {
      expect(response.status).toBe(200);

      expect(
        response.headers.get("cache-control"),
      ).toBe("no-store");

      const body = await response.json();

      expect(body).toStrictEqual({
        success: true,
        data: {
          entityId: expect.any(String),
          version: expect.any(Number),
          changed: expect.any(Boolean),
        },
      });

      return body.data;
    }

    async function expectFailure(
      response: Response,
      status: number,
      code: string,
    ) {
      expect(response.status).toBe(status);

      expect(
        response.headers.get("cache-control"),
      ).toBe("no-store");

      expect(await response.json())
        .toStrictEqual({
          success: false,
          error: {
            code,
            message: expect.any(String),
          },
        });
    }

    async function expectReceiptCount(
      userId: string,
      count: number,
    ) {
      const snapshot = await collection(
        userId,
        COLLECTIONS.GROWTH_OPERATION_RECEIPTS,
      ).get();

      expect(snapshot.size).toBe(count);
    }

    it("authenticates a real emulator token and persists a domain", async () => {
      const user = await createUser();

      const result = await expectSuccess(
        await createDomain(user.token),
      );

      expect(result.version).toBe(1);
      expect(result.changed).toBe(true);

      const snapshot = await collection(
        user.userId,
        COLLECTIONS.GROWTH_DOMAINS,
      ).doc(result.entityId).get();

      expect(snapshot.exists).toBe(true);

      expect(snapshot.data()).toMatchObject({
        id: result.entityId,
        userId: user.userId,
        name: "Professional development",
        normalizedName: "professional development",
        version: 1,
      });

      await expectReceiptCount(user.userId, 1);
    }, 30000);

    it("executes a versioned update through the authenticated route", async () => {
      const user = await createUser();

      const created = await expectSuccess(
        await createDomain(user.token),
      );

      const updated = await expectSuccess(
        await execute(
          user.token,
          "organization.updateDomain",
          {
            entityId: created.entityId,
            expectedVersion: 1,
            changes: {
              name: "Personal development",
            },
          },
        ),
      );

      expect(updated).toStrictEqual({
        entityId: created.entityId,
        version: 2,
        changed: true,
      });

      const snapshot = await collection(
        user.userId,
        COLLECTIONS.GROWTH_DOMAINS,
      ).doc(created.entityId).get();

      expect(snapshot.data()).toMatchObject({
        userId: user.userId,
        name: "Personal development",
        normalizedName: "personal development",
        version: 2,
      });

      await expectReceiptCount(user.userId, 2);
    }, 30000);

    it("rejects missing and invalid authentication without writes", async () => {
      const user = await createUser();

      const before = await readState(
        user.userId,
      );

      await expectFailure(
        await createDomain(undefined),
        401,
        "UNAUTHENTICATED",
      );

      await expectFailure(
        await createDomain("invalid-token"),
        401,
        "UNAUTHENTICATED",
      );

      expect(await readState(user.userId))
        .toStrictEqual(before);
    }, 30000);

    it("rejects client-supplied ownership despite valid authentication", async () => {
      const user = await createUser();

      const before = await readState(
        user.userId,
      );

      await expectFailure(
        await execute(
          user.token,
          "organization.createDomain",
          {
            name: "Unauthorized ownership",
            order: 0,
            userId: "another-user",
          },
        ),
        400,
        "VALIDATION_FAILED",
      );

      expect(await readState(user.userId))
        .toStrictEqual(before);
    }, 30000);

    it("replays committed receipts and rejects conflicting requests", async () => {
      const user = await createUser();

      const operationId = randomUUID();

      const first = await expectSuccess(
        await createDomain(
          user.token,
          "Professional development",
          operationId,
        ),
      );

      const committed = await readState(
        user.userId,
      );

      const replay = await expectSuccess(
        await createDomain(
          user.token,
          "Professional development",
          operationId,
        ),
      );

      expect(replay).toStrictEqual(first);

      expect(await readState(user.userId))
        .toStrictEqual(committed);

      await expectFailure(
        await createDomain(
          user.token,
          "Different domain",
          operationId,
        ),
        409,
        "OPERATION_ID_CONFLICT",
      );

      expect(await readState(user.userId))
        .toStrictEqual(committed);

      await expectReceiptCount(user.userId, 1);
    }, 30000);

    it("prevents authenticated users from mutating another user's entity", async () => {
      const firstUser = await createUser();
      const secondUser = await createUser();

      const first = await expectSuccess(
        await createDomain(firstUser.token),
      );

      await expectSuccess(
        await createDomain(secondUser.token),
      );

      const firstBefore = await readState(
        firstUser.userId,
      );

      const secondBefore = await readState(
        secondUser.userId,
      );

      await expectFailure(
        await execute(
          secondUser.token,
          "organization.updateDomain",
          {
            entityId: first.entityId,
            expectedVersion: 1,
            changes: {
              name: "Unauthorized update",
            },
          },
        ),
        404,
        "NOT_FOUND",
      );

      expect(await readState(firstUser.userId))
        .toStrictEqual(firstBefore);

      expect(await readState(secondUser.userId))
        .toStrictEqual(secondBefore);

      await expectReceiptCount(firstUser.userId, 1);
      await expectReceiptCount(secondUser.userId, 1);
    }, 30000);

    it("creates a skill through the authenticated API", async () => {
      const user = await createUser();

      const result = await expectSuccess(
        await execute(
          user.token,
          "skill.createSkill",
          {
            title: "TypeScript",
            targetProficiency: 5,
          },
        ),
      );

      expect(result).toMatchObject({
        version: 1,
        changed: true,
      });

      const stored = await collection(
        user.userId,
        COLLECTIONS.GROWTH_SKILLS,
      ).doc(result.entityId).get();

      expect(stored.data()).toMatchObject({
        id: result.entityId,
        userId: user.userId,
        title: "TypeScript",
        currentProficiency: 0,
        targetProficiency: 5,
      });

      await expectReceiptCount(user.userId, 1);
    }, 30000);

    it("records and corrects an assessment through the API", async () => {
      const user = await createUser();

      const skill = await expectSuccess(
        await execute(
          user.token,
          "skill.createSkill",
          { title: "TypeScript" },
        ),
      );

      const assessment = await expectSuccess(
        await execute(
          user.token,
          "skill.recordAssessment",
          {
            skillId: skill.entityId,
            proficiency: 3,
            assessedAt: new Date().toISOString(),
          },
        ),
      );

      const corrected = await expectSuccess(
        await execute(
          user.token,
          "skill.correctAssessment",
          {
            entityId: assessment.entityId,
            expectedVersion: 1,
            changes: { proficiency: 4 },
          },
        ),
      );

      expect(corrected).toMatchObject({
        version: 2,
        changed: true,
      });

      const stored = await collection(
        user.userId,
        COLLECTIONS.GROWTH_SKILLS,
      ).doc(skill.entityId).get();

      expect(stored.data()).toMatchObject({
        currentProficiency: 4,
        currentAssessmentId: assessment.entityId,
        version: 3,
      });

      const revisions = await collection(
        user.userId,
        COLLECTIONS.GROWTH_RECORD_REVISIONS,
      ).get();

      expect(revisions.size).toBe(2);

      await expectReceiptCount(user.userId, 3);
    }, 30000);

    it("rejects unauthenticated Skills mutations", async () => {
      const user = await createUser();

      const before = await readState(user.userId);

      for (const token of [
        undefined,
        "invalid-token",
      ]) {
        await expectFailure(
          await execute(
            token,
            "skill.createSkill",
            { title: "TypeScript" },
          ),
          401,
          "UNAUTHENTICATED",
        );
      }

      expect(await readState(user.userId))
        .toStrictEqual(before);
    }, 30000);

    it("rejects client-controlled Skills ownership and proficiency", async () => {
      const user = await createUser();

      const before = await readState(user.userId);

      for (const controlled of [
        { userId: "another-user" },
        { currentProficiency: 5 },
        { version: 100 },
      ]) {
        await expectFailure(
          await execute(
            user.token,
            "skill.createSkill",
            {
              title: "TypeScript",
              ...controlled,
            },
          ),
          400,
          "VALIDATION_FAILED",
        );
      }

      expect(await readState(user.userId))
        .toStrictEqual(before);
    }, 30000);

    it("prevents cross-user Skills mutations", async () => {
      const owner = await createUser();
      const outsider = await createUser();

      const skill = await expectSuccess(
        await execute(
          owner.token,
          "skill.createSkill",
          { title: "TypeScript" },
        ),
      );

      const ownerBefore = await readState(owner.userId);
      const outsiderBefore = await readState(outsider.userId);

      await expectFailure(
        await execute(
          outsider.token,
          "skill.updateSkill",
          {
            entityId: skill.entityId,
            expectedVersion: 1,
            changes: { favorite: true },
          },
        ),
        404,
        "NOT_FOUND",
      );

      expect(await readState(owner.userId))
        .toStrictEqual(ownerBefore);

      expect(await readState(outsider.userId))
        .toStrictEqual(outsiderBefore);
    }, 30000);

    it("replays Skills receipts and rejects conflicting requests", async () => {
      const user = await createUser();
      const operationId = randomUUID();

      const first = await expectSuccess(
        await execute(
          user.token,
          "skill.createSkill",
          { title: "TypeScript" },
          operationId,
        ),
      );

      const committed = await readState(user.userId);

      const replay = await expectSuccess(
        await execute(
          user.token,
          "skill.createSkill",
          { title: "TypeScript" },
          operationId,
        ),
      );

      expect(replay).toStrictEqual(first);

      await expectFailure(
        await execute(
          user.token,
          "skill.createSkill",
          { title: "JavaScript" },
          operationId,
        ),
        409,
        "OPERATION_ID_CONFLICT",
      );

      expect(await readState(user.userId))
        .toStrictEqual(committed);

      await expectReceiptCount(user.userId, 1);
    }, 30000);

    it("rejects a token belonging to a disabled account", async () => {
      const user = await createUser();

      await auth.updateUser(
        user.userId,
        { disabled: true },
      );

      const before = await readState(
        user.userId,
      );

      await expectFailure(
        await createDomain(user.token),
        401,
        "UNAUTHENTICATED",
      );

      expect(await readState(user.userId))
        .toStrictEqual(before);
    }, 30000);
  },
);
