import { testFirestoreHost, testAuthHost, testFirestorePort } from "@/features/growth/testing/serverEmulators";
import { randomUUID } from "node:crypto";

import {
  initializeApp as initializeClientApp,
  deleteApp as deleteClientApp,
} from "firebase/app";

import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  type User,
} from "firebase/auth";

import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore as getClientFirestore,
  setDoc,
  terminate,
  updateDoc,
} from "firebase/firestore";


import {
  initializeApp,
  deleteApp,
  type App,
} from "firebase-admin/app";

import {
  getFirestore,
  type Firestore,
  type DocumentReference,
} from "firebase-admin/firestore";

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  growthAdminUniqueKeyDocument,
} from "@/lib/firebase/growthAdminReferences";

import type {
  GrowthOrganizationNameReservationIdentity,
} from "@/types/growth/organizationNameReservation";

import {
  createGrowthOrganizationNameReservationIdentity,
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  loadGrowthOrganizationNameReservation,
} from "./nameReservationLoader";

import {
  acquireGrowthOrganizationNameReservation,
} from "./nameReservationAcquisition";

import {
  parseGrowthOrganizationNameReservation,
} from "./nameReservationDocuments";

import {
  releaseGrowthOrganizationNameReservation,
} from "./nameReservationRelease";

import {
  transferGrowthOrganizationNameReservation,
} from "./nameReservationTransfer";


/* =========================================================
   Emulator configuration
========================================================= */

const emulator = {
  enabled: process.env.GROWTH_EMULATOR_TESTS === "1",
  projectId: "demo-shangri-la",
  address: testFirestoreHost,
};

const TIMESTAMP = "2026-12-13T12:00:00.000Z";

/* =========================================================
   Integration harness
========================================================= */

describe.skipIf(!emulator.enabled)(
  "Growth name reservations against Firestore",
  () => {
    let app: App | undefined;
    let database: Firestore;

    const cleanupReferences =
      new Map<string, DocumentReference>();

    const testUsers = new Set<string>();

    function createTestUser(): string {
      const userId = `growth-test-${randomUUID()}`;

      testUsers.add(userId);

      return userId;
    }

    function createEntityId(): string {
      return randomUUID();
    }

    function reservationReference(
      userId: string,
      identity: GrowthOrganizationNameReservationIdentity,
    ): DocumentReference {
      if (!testUsers.has(userId)) {
        throw new Error(
          "Reservation integration tests require a test-owned user.",
        );
      }

      const documentId =
        deriveGrowthOrganizationNameReservationId(identity);

      const reference =
        growthAdminUniqueKeyDocument(
          database,
          userId,
          documentId,
        );

      const expectedPath =
        `users/${userId}/growthUniqueKeys/${documentId}`;

      if (reference.path !== expectedPath) {
        throw new Error(
          "Unexpected reservation document path.",
        );
      }

      cleanupReferences.set(
        reference.path,
        reference,
      );

      return reference;
    }

    async function acquire(
      userId: string,
      identity: GrowthOrganizationNameReservationIdentity,
      entityId: string,
    ) {
      reservationReference(userId, identity);

      return database.runTransaction(
        async (transaction) => {
          const context = {
            userId,
            database,
            transaction,
          };

          const loaded =
            await loadGrowthOrganizationNameReservation(
              context,
              identity,
            );

          return acquireGrowthOrganizationNameReservation(
            context,
            {
              loaded,
              entityId,
              timestamp: TIMESTAMP,
            },
          );
        },
      );
    }

    async function release(
      userId: string,
      identity: GrowthOrganizationNameReservationIdentity,
      entityId: string,
      abort = false,
    ) {
      reservationReference(userId, identity);

      return database.runTransaction(
        async (transaction) => {
          const context = {
            userId,
            database,
            transaction,
          };

          const loaded =
            await loadGrowthOrganizationNameReservation(
              context,
              identity,
            );

          const result =
            releaseGrowthOrganizationNameReservation(
              context,
              { loaded, entityId },
            );

          if (abort) {
            throw new Error("Intentional transaction rollback");
          }

          return result;
        },
      );
    }

    async function transfer(
      userId: string,
      sourceIdentity: GrowthOrganizationNameReservationIdentity,
      destinationIdentity: GrowthOrganizationNameReservationIdentity,
      entityId: string,
      abort = false,
    ) {
      reservationReference(userId, sourceIdentity);
      reservationReference(userId, destinationIdentity);

      return database.runTransaction(
        async (transaction) => {
          const context = {
            userId,
            database,
            transaction,
          };

          const source =
            await loadGrowthOrganizationNameReservation(
              context,
              sourceIdentity,
            );

          const destination =
            await loadGrowthOrganizationNameReservation(
              context,
              destinationIdentity,
            );

          const result =
            transferGrowthOrganizationNameReservation(
              context,
              {
                source,
                destination,
                entityId,
                timestamp: "2026-12-13T13:00:00.000Z",
              },
            );

          if (abort) {
            throw new Error("Intentional transaction rollback");
          }

          return result;
        },
      );
    }

    async function readReservation(
      userId: string,
      identity: GrowthOrganizationNameReservationIdentity,
    ) {
      const reference =
        reservationReference(userId, identity);

      const snapshot = await reference.get();

      if (!snapshot.exists) {
        return undefined;
      }

      return parseGrowthOrganizationNameReservation(
        snapshot.data(),
        {
          documentId: reference.id,
          userId,
          identity,
        },
      );
    }

    /* -----------------------------------------------------
       Setup and cleanup
    ----------------------------------------------------- */

    beforeAll(async () => {
      if (
        process.env.FIRESTORE_EMULATOR_HOST &&
        process.env.FIRESTORE_EMULATOR_HOST !==
          emulator.address
      ) {
        throw new Error(
          "Unexpected Firestore emulator address.",
        );
      }

      vi.stubEnv(
        "FIRESTORE_EMULATOR_HOST",
        emulator.address,
      );

      app = initializeApp(
        {
          projectId: emulator.projectId,
        },
        `growth-reservations-${randomUUID()}`,
      );

      database = getFirestore(app);

      /*
       * Explicit local endpoint configuration prevents
       * fallback to the production Firestore service.
       */
      database.settings({
        host: emulator.address,
        ssl: false,
      });

      /*
       * Confirm that Firestore responds before executing
       * any mutation tests.
       */
      const probeUser = createTestUser();

      const probeIdentity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Emulator connectivity probe",
        );

      const probe =
        reservationReference(
          probeUser,
          probeIdentity,
        );

      const snapshot = await probe.get();

      if (snapshot.exists) {
        throw new Error(
          "Unexpected existing emulator probe document.",
        );
      }
    }, 30_000);

    afterEach(async () => {
      const references = [
        ...cleanupReferences.values(),
      ];

      const results = await Promise.allSettled(
        references.map((reference) =>
          reference.delete(),
        ),
      );

      const failures = results.filter(
        (result) => result.status === "rejected",
      );

      if (failures.length > 0) {
        throw new AggregateError(
          failures.map((failure) => failure.reason),
          "Reservation integration cleanup failed.",
        );
      }

      cleanupReferences.clear();
      testUsers.clear();
    }, 30_000);

    afterAll(async () => {
      try {
        if (app) {
          try {
            await database?.terminate();
          } finally {
            await deleteApp(app);
          }
        }
      } finally {
        vi.unstubAllEnvs();
      }
    }, 30_000);

    /* =====================================================
       Acquisition and persistence
    ===================================================== */

    it("persists an authoritative domain reservation", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Professional Development",
        );

      const result = await acquire(
        userId,
        identity,
        entityId,
      );

      const stored = await readReservation(
        userId,
        identity,
      );

      expect(stored).toEqual(result);

      expect(stored).toEqual({
        id: deriveGrowthOrganizationNameReservationId(
          identity,
        ),
        userId,
        entityId,
        scope: { kind: "domain" },
        normalizedName: "professional development",
        createdAt: TIMESTAMP,
      });
    }, 30_000);

    it.each([
      { kind: "domain" },
      { kind: "tag" },
      {
        kind: "category",
        domainId: "parent-domain",
      },
      {
        kind: "subcategory",
        categoryId: "parent-category",
      },
    ] as const)(
      "persists a reservation for scope $kind",
      async (scope) => {
        const userId = createTestUser();
        const entityId = createEntityId();

        const identity =
          createGrowthOrganizationNameReservationIdentity(
            scope,
            "Programming",
          );

        await acquire(
          userId,
          identity,
          entityId,
        );

        expect(
          await readReservation(userId, identity),
        ).toMatchObject({
          userId,
          entityId,
          scope,
          normalizedName: "programming",
          createdAt: TIMESTAMP,
        });
      },
      30_000,
    );

    /* =====================================================
       Duplicate acquisition
    ===================================================== */

    it("rejects a name already reserved by another entity", async () => {
      const userId = createTestUser();
      const firstEntityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const original = await acquire(
        userId,
        identity,
        firstEntityId,
      );

      await expect(
        acquire(
          userId,
          identity,
          createEntityId(),
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        await readReservation(userId, identity),
      ).toEqual(original);
    }, 30_000);

    it("rejects duplicate acquisition by the existing holder", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const original = await acquire(
        userId,
        identity,
        entityId,
      );

      await expect(
        acquire(userId, identity, entityId),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await readReservation(userId, identity),
      ).toEqual(original);
    }, 30_000);

    it("protects canonically equivalent names", async () => {
      const userId = createTestUser();

      const originalIdentity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Café",
        );

      const equivalentIdentity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "CAFE\u0301",
        );

      expect(equivalentIdentity).toEqual(
        originalIdentity,
      );

      const original = await acquire(
        userId,
        originalIdentity,
        createEntityId(),
      );

      await expect(
        acquire(
          userId,
          equivalentIdentity,
          createEntityId(),
        ),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        await readReservation(
          userId,
          originalIdentity,
        ),
      ).toEqual(original);
    }, 30_000);

    /* =====================================================
       Concurrent acquisition
    ===================================================== */

    it("permits exactly one competing acquisition", async () => {
      const userId = createTestUser();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Concurrent Development",
        );

      const entityIds = [
        createEntityId(),
        createEntityId(),
      ];

      const results = await Promise.allSettled(
        entityIds.map((entityId) =>
          acquire(
            userId,
            identity,
            entityId,
          ),
        ),
      );

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0]?.reason).toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        await readReservation(userId, identity),
      ).toEqual(successful[0]?.value);
    }, 60_000);

    /* =====================================================
       User and scope isolation
    ===================================================== */

    it("allows identical names for independent users", async () => {
      const firstUser = createTestUser();
      const secondUser = createTestUser();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const firstEntity = createEntityId();
      const secondEntity = createEntityId();

      await Promise.all([
        acquire(firstUser, identity, firstEntity),
        acquire(secondUser, identity, secondEntity),
      ]);

      const first = await readReservation(
        firstUser,
        identity,
      );

      const second = await readReservation(
        secondUser,
        identity,
      );

      expect(first?.id).toBe(second?.id);

      expect(first).toMatchObject({
        userId: firstUser,
        entityId: firstEntity,
      });

      expect(second).toMatchObject({
        userId: secondUser,
        entityId: secondEntity,
      });
    }, 30_000);

    it("allows identical names across organization scopes", async () => {
      const userId = createTestUser();

      const scopes = [
        { kind: "domain" },
        { kind: "tag" },
        {
          kind: "category",
          domainId: "domain-one",
        },
        {
          kind: "category",
          domainId: "domain-two",
        },
        {
          kind: "subcategory",
          categoryId: "category-one",
        },
        {
          kind: "subcategory",
          categoryId: "category-two",
        },
      ] as const;

      const identities = scopes.map((scope) =>
        createGrowthOrganizationNameReservationIdentity(
          scope,
          "Development",
        ),
      );

      const results = await Promise.all(
        identities.map((identity) =>
          acquire(
            userId,
            identity,
            createEntityId(),
          ),
        ),
      );

      expect(
        new Set(results.map((result) => result.id))
          .size,
      ).toBe(scopes.length);

      for (const [index, identity] of identities.entries()) {
        expect(
          await readReservation(userId, identity),
        ).toEqual(results[index]);
      }
    }, 60_000);

    /* =====================================================
       Release and ownership
    ===================================================== */

    it("releases an owned reservation and permits reacquisition", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const original = await acquire(
        userId, identity, entityId,
      );

      expect(
        await release(userId, identity, entityId),
      ).toEqual(original);

      expect(
        await readReservation(userId, identity),
      ).toBeUndefined();

      const nextEntityId = createEntityId();

      await acquire(userId, identity, nextEntityId);

      expect(
        await readReservation(userId, identity),
      ).toMatchObject({
        entityId: nextEntityId,
      });
    }, 30_000);

    it("rejects release by an incorrect holder", async () => {
      const userId = createTestUser();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const original = await acquire(
        userId, identity, createEntityId(),
      );

      await expect(
        release(userId, identity, createEntityId()),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await readReservation(userId, identity),
      ).toEqual(original);
    }, 30_000);

    it("rejects release of a missing reservation", async () => {
      const userId = createTestUser();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "tag" },
          "Missing",
        );

      await expect(
        release(userId, identity, createEntityId()),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await readReservation(userId, identity),
      ).toBeUndefined();
    }, 30_000);

    it("preserves an owned reservation when release rolls back", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const original = await acquire(
        userId, identity, entityId,
      );

      await expect(
        release(userId, identity, entityId, true),
      ).rejects.toThrow("Intentional transaction rollback");

      expect(
        await readReservation(userId, identity),
      ).toEqual(original);
    }, 30_000);

    /* =====================================================
       Atomic reservation transfer
    ===================================================== */

    it("atomically transfers a reservation during rename", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Professional Growth",
        );

      const original = await acquire(
        userId, source, entityId,
      );

      const result = await transfer(
        userId, source, destination, entityId,
      );

      expect(result).toMatchObject({
        changed: true,
        previousReservation: original,
      });

      expect(
        await readReservation(userId, source),
      ).toBeUndefined();

      expect(
        await readReservation(userId, destination),
      ).toMatchObject({
        entityId,
        normalizedName: "professional growth",
        createdAt: "2026-12-13T13:00:00.000Z",
      });

      expect(
        await readReservation(userId, destination),
      ).toEqual(result.reservation);
    }, 30_000);

    it.each([
      [
        { kind: "category", domainId: "domain-one" },
        { kind: "category", domainId: "domain-two" },
      ],
      [
        { kind: "subcategory", categoryId: "category-one" },
        { kind: "subcategory", categoryId: "category-two" },
      ],
    ] as const)(
      "transfers a reservation between parent scopes",
      async (sourceScope, destinationScope) => {
        const userId = createTestUser();
        const entityId = createEntityId();

        const source =
          createGrowthOrganizationNameReservationIdentity(
            sourceScope,
            "Programming",
          );

        const destination =
          createGrowthOrganizationNameReservationIdentity(
            destinationScope,
            "Programming",
          );

        await acquire(userId, source, entityId);

        const result = await transfer(
          userId, source, destination, entityId,
        );

        expect(result.changed).toBe(true);

        expect(
          await readReservation(userId, source),
        ).toBeUndefined();

        expect(
          await readReservation(userId, destination),
        ).toMatchObject({
          entityId,
          scope: destinationScope,
          normalizedName: "programming",
        });
      },
      30_000,
    );

    it("preserves the document for a canonical no-op transfer", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "DEVELOPMENT",
        );

      const original = await acquire(
        userId, source, entityId,
      );

      const reference =
        reservationReference(userId, source);

      const before = await reference.get();

      const result = await transfer(
        userId, source, destination, entityId,
      );

      const after = await reference.get();

      expect(result).toEqual({
        changed: false,
        reservation: original,
      });

      expect(after.data()).toEqual(before.data());
      expect(after.updateTime).toEqual(before.updateTime);
    }, 30_000);

    /* =====================================================
       Transfer conflict protection
    ===================================================== */

    it("preserves both reservations when the destination is occupied", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Learning",
        );

      const originalSource = await acquire(
        userId, source, entityId,
      );

      const originalDestination = await acquire(
        userId, destination, createEntityId(),
      );

      await expect(
        transfer(userId, source, destination, entityId),
      ).rejects.toMatchObject({
        code: "VALIDATION_FAILED",
      });

      expect(
        await readReservation(userId, source),
      ).toEqual(originalSource);

      expect(
        await readReservation(userId, destination),
      ).toEqual(originalDestination);
    }, 30_000);

    it("rejects transfer of a reservation owned by another entity", async () => {
      const userId = createTestUser();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Learning",
        );

      const original = await acquire(
        userId, source, createEntityId(),
      );

      await expect(
        transfer(
          userId, source, destination, createEntityId(),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await readReservation(userId, source),
      ).toEqual(original);

      expect(
        await readReservation(userId, destination),
      ).toBeUndefined();
    }, 30_000);

    it("rejects transfer when the source reservation is missing", async () => {
      const userId = createTestUser();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Learning",
        );

      await expect(
        transfer(
          userId, source, destination, createEntityId(),
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await readReservation(userId, source),
      ).toBeUndefined();

      expect(
        await readReservation(userId, destination),
      ).toBeUndefined();
    }, 30_000);

    /* =====================================================
       Transaction rollback
    ===================================================== */

    it("rolls back both staged writes during a failed transfer", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Learning",
        );

      const original = await acquire(
        userId, source, entityId,
      );

      await expect(
        transfer(
          userId, source, destination, entityId, true,
        ),
      ).rejects.toThrow("Intentional transaction rollback");

      expect(
        await readReservation(userId, source),
      ).toEqual(original);

      expect(
        await readReservation(userId, destination),
      ).toBeUndefined();
    }, 30_000);

    it("rolls back a staged acquisition when the transaction fails", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Development",
        );

      reservationReference(userId, identity);

      await expect(
        database.runTransaction(async (transaction) => {
          const context = {
            userId,
            database,
            transaction,
          };

          const loaded =
            await loadGrowthOrganizationNameReservation(
              context,
              identity,
            );

          acquireGrowthOrganizationNameReservation(
            context,
            {
              loaded,
              entityId,
              timestamp: TIMESTAMP,
            },
          );

          throw new Error("Intentional transaction rollback");
        }),
      ).rejects.toThrow("Intentional transaction rollback");

      expect(
        await readReservation(userId, identity),
      ).toBeUndefined();

      await acquire(userId, identity, entityId);

      expect(
        await readReservation(userId, identity),
      ).toMatchObject({ entityId });
    }, 30_000);


    /* =====================================================
       Concurrent reservation transfers
    ===================================================== */

    it("permits only one transfer to a competing destination", async () => {
      const userId = createTestUser();

      const firstEntity = createEntityId();
      const secondEntity = createEntityId();

      const firstSource =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "First Source",
        );

      const secondSource =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Second Source",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Shared Destination",
        );

      const firstOriginal = await acquire(
        userId, firstSource, firstEntity,
      );

      const secondOriginal = await acquire(
        userId, secondSource, secondEntity,
      );

      const results = await Promise.allSettled([
        transfer(
          userId, firstSource, destination, firstEntity,
        ),
        transfer(
          userId, secondSource, destination, secondEntity,
        ),
      ]);

      expect(
        results.filter(
          (result) => result.status === "fulfilled",
        ),
      ).toHaveLength(1);

      expect(
        results.filter(
          (result) => result.status === "rejected",
        ),
      ).toHaveLength(1);

      const stored = await readReservation(
        userId, destination,
      );

      if (results[0].status === "fulfilled") {
        expect(stored).toEqual(
          results[0].value.reservation,
        );

        expect(results[1]).toMatchObject({
          status: "rejected",
          reason: { code: "VALIDATION_FAILED" },
        });

        expect(
          await readReservation(userId, firstSource),
        ).toBeUndefined();

        expect(
          await readReservation(userId, secondSource),
        ).toEqual(secondOriginal);
      } else {
        expect(results[0].reason).toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(stored).toMatchObject({
          entityId: secondEntity,
        });

        expect(
          await readReservation(userId, firstSource),
        ).toEqual(firstOriginal);

        expect(
          await readReservation(userId, secondSource),
        ).toBeUndefined();
      }
    }, 60_000);

    it("permits only one competing transfer from the same source", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Original",
        );

      const destinations = [
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "First Destination",
        ),
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Second Destination",
        ),
      ];

      await acquire(userId, source, entityId);

      const results = await Promise.allSettled(
        destinations.map((destination) =>
          transfer(
            userId, source, destination, entityId,
          ),
        ),
      );

      const successful = results.filter(
        (result) => result.status === "fulfilled",
      );

      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successful).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(rejected[0]?.reason).toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(
        await readReservation(userId, source),
      ).toBeUndefined();

      const stored = await Promise.all(
        destinations.map((destination) =>
          readReservation(userId, destination),
        ),
      );

      expect(
        stored.filter(
          (reservation) => reservation !== undefined,
        ),
      ).toEqual([
        successful[0]?.value.reservation,
      ]);
    }, 60_000);

    it("resolves competing acquisition and transfer without losing ownership", async () => {
      const userId = createTestUser();

      const sourceEntity = createEntityId();
      const competingEntity = createEntityId();

      const source =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "tag" },
          "Original",
        );

      const destination =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "tag" },
          "Shared",
        );

      const original = await acquire(
        userId, source, sourceEntity,
      );

      const results = await Promise.allSettled([
        transfer(
          userId, source, destination, sourceEntity,
        ),
        acquire(
          userId, destination, competingEntity,
        ),
      ]);

      expect(
        results.filter(
          (result) => result.status === "fulfilled",
        ),
      ).toHaveLength(1);

      const stored = await readReservation(
        userId, destination,
      );

      if (results[0].status === "fulfilled") {
        expect(stored).toEqual(
          results[0].value.reservation,
        );

        expect(results[1]).toMatchObject({
          status: "rejected",
          reason: { code: "VALIDATION_FAILED" },
        });

        expect(
          await readReservation(userId, source),
        ).toBeUndefined();
      } else {
        expect(results[0].reason).toMatchObject({
          code: "VALIDATION_FAILED",
        });

        expect(stored).toMatchObject({
          entityId: competingEntity,
        });

        expect(
          await readReservation(userId, source),
        ).toEqual(original);
      }
    }, 60_000);

    /* =====================================================
       Transaction retry isolation
    ===================================================== */

    it("rejects stale reservation results during a retried transaction", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Retry Isolation",
        );

      reservationReference(userId, identity);

      let attempts = 0;

      let stale:
        | Awaited<
            ReturnType<
              typeof loadGrowthOrganizationNameReservation
            >
          >
        | undefined;

      await expect(
        database.runTransaction(
          async (transaction) => {
            attempts += 1;

            const context = {
              userId,
              database,
              transaction,
            };

            if (attempts === 1) {
              stale =
                await loadGrowthOrganizationNameReservation(
                  context,
                  identity,
                );

              throw Object.assign(
                new Error("Intentional retry"),
                { code: 10 },
              );
            }

            if (!stale) {
              throw new Error(
                "Missing first-attempt reservation result.",
              );
            }

            return acquireGrowthOrganizationNameReservation(
              context,
              {
                loaded: stale,
                entityId,
                timestamp: TIMESTAMP,
              },
            );
          },
          { maxAttempts: 2 },
        ),
      ).rejects.toMatchObject({
        code: "INTEGRITY_ERROR",
      });

      expect(attempts).toBe(2);

      expect(
        await readReservation(userId, identity),
      ).toBeUndefined();
    }, 60_000);

    it("successfully acquires using fresh reads after a transaction retry", async () => {
      const userId = createTestUser();
      const entityId = createEntityId();

      const identity =
        createGrowthOrganizationNameReservationIdentity(
          { kind: "domain" },
          "Fresh Retry",
        );

      reservationReference(userId, identity);

      let attempts = 0;

      const loadedResults: unknown[] = [];

      const result = await database.runTransaction(
        async (transaction) => {
          attempts += 1;

          const context = {
            userId,
            database,
            transaction,
          };

          const loaded =
            await loadGrowthOrganizationNameReservation(
              context,
              identity,
            );

          loadedResults.push(loaded);

          const reservation =
            acquireGrowthOrganizationNameReservation(
              context,
              {
                loaded,
                entityId,
                timestamp: TIMESTAMP,
              },
            );

          if (attempts === 1) {
            throw Object.assign(
              new Error("Intentional retry"),
              { code: 10 },
            );
          }

          return reservation;
        },
        { maxAttempts: 2 },
      );

      expect(attempts).toBe(2);

      expect(loadedResults).toHaveLength(2);

      expect(loadedResults[0]).not.toBe(
        loadedResults[1],
      );

      expect(
        await readReservation(userId, identity),
      ).toEqual(result);

      expect(result).toMatchObject({
        userId,
        entityId,
        createdAt: TIMESTAMP,
      });
    }, 60_000);


    /* =====================================================
       Reservation client security
    ===================================================== */

    it.each([
      "owner",
      "other-user",
      "unauthenticated",
    ] as const)(
      "denies all reservation access to a %s client",
      async (accessType) => {
        const runId = randomUUID();

        const clientApp = initializeClientApp(
          {
            projectId: emulator.projectId,
            apiKey: "demo-api-key",
          },
          `growth-security-${runId}`,
        );

        let clientUser: User | undefined;
        let clientDb:
          | ReturnType<typeof getClientFirestore>
          | undefined;

        try {
          const auth = getAuth(clientApp);

          connectAuthEmulator(
            auth,
            `http://${testAuthHost}`,
            { disableWarnings: true },
          );

          clientDb = getClientFirestore(clientApp);

          connectFirestoreEmulator(
            clientDb,
            "127.0.0.1",
            testFirestorePort,
          );

          if (accessType !== "unauthenticated") {
            clientUser = (
              await createUserWithEmailAndPassword(
                auth,
                `growth-security-${runId}@example.test`,
                `Fixture-${randomUUID()}`,
              )
            ).user;

            expect(auth.currentUser?.uid).toBe(
              clientUser.uid,
            );
          } else {
            expect(auth.currentUser).toBeNull();
          }

          let userId: string;

          if (accessType === "owner") {
            if (!clientUser) {
              throw new Error(
                "Missing authenticated test owner.",
              );
            }

            userId = clientUser.uid;
            testUsers.add(userId);
          } else {
            userId = createTestUser();

            expect(clientUser?.uid).not.toBe(userId);
          }

          const entityId = createEntityId();

          const existingIdentity =
            createGrowthOrganizationNameReservationIdentity(
              { kind: "domain" },
              "Protected Reservation",
            );

          const missingIdentity =
            createGrowthOrganizationNameReservationIdentity(
              { kind: "domain" },
              "Unauthorized Reservation",
            );

          const original = await acquire(
            userId,
            existingIdentity,
            entityId,
          );

          const existingReference =
            reservationReference(
              userId,
              existingIdentity,
            );

          const missingReference =
            reservationReference(
              userId,
              missingIdentity,
            );

          const existingClientReference = doc(
            clientDb,
            existingReference.path,
          );

          const missingClientReference = doc(
            clientDb,
            missingReference.path,
          );

          const clientCollection = collection(
            clientDb,
            "users",
            userId,
            "growthUniqueKeys",
          );

          const denied = {
            code: "permission-denied",
          };

          const before = await existingReference.get();

          // Direct document reads.
          await expect(
            getDocFromServer(existingClientReference),
          ).rejects.toMatchObject(denied);

          // Collection queries.
          await expect(
            getDocsFromServer(clientCollection),
          ).rejects.toMatchObject(denied);

          // Creation using a structurally valid reservation.
          await expect(
            setDoc(missingClientReference, {
              ...original,
              id: missingReference.id,
              normalizedName:
                missingIdentity.normalizedName,
            }),
          ).rejects.toMatchObject(denied);

          // Updating an existing reservation.
          await expect(
            updateDoc(existingClientReference, {
              entityId: createEntityId(),
            }),
          ).rejects.toMatchObject(denied);

          // Replacing an existing reservation.
          await expect(
            setDoc(existingClientReference, {
              ...original,
              entityId: createEntityId(),
            }),
          ).rejects.toMatchObject(denied);

          // Deleting an existing reservation.
          await expect(
            deleteDoc(existingClientReference),
          ).rejects.toMatchObject(denied);

          // Verify that no unauthorized writes persisted.
          const after = await existingReference.get();

          expect(after.data()).toEqual(before.data());
          expect(after.updateTime).toEqual(
            before.updateTime,
          );

          expect(
            await readReservation(
              userId,
              existingIdentity,
            ),
          ).toEqual(original);

          expect(
            await readReservation(
              userId,
              missingIdentity,
            ),
          ).toBeUndefined();
        } finally {
          try {
            if (clientUser) {
              await deleteUser(clientUser);
            }
          } finally {
            try {
              if (clientDb) {
                await terminate(clientDb);
              }
            } finally {
              await deleteClientApp(clientApp);
            }
          }
        }
      },
      60_000,
    );

  },
);
