import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("./nameReservationHolder", () => ({
  resolveGrowthNameReservationHolder: vi.fn(),
}));

import type {
  DocumentReference,
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import {
  createGrowthDomainCandidate,
  createGrowthCategoryCandidate,
  createGrowthSubcategoryCandidate,
  createGrowthTagCandidate,
} from "./entityConstruction";

import {
  deriveGrowthEntityReservationIdentity,
  type GrowthReservationIdentityEntity,
} from "./entityReservationIdentity";

import {
  deriveGrowthOrganizationNameReservationId,
} from "./nameReservationIdentity";

import {
  prepareGrowthReservationAcquisition,
  prepareGrowthReservationOwnership,
  prepareGrowthReservationTransition,
} from "./nameReservationPreparation";

import {
  resolveGrowthNameReservationHolder,
} from "./nameReservationHolder";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import type {
  GrowthNameReservationLoadingContext,
} from "./nameReservationLoader";

const TIMESTAMP = "2026-12-13T12:00:00.000Z";
const USER_ID = "user-1";

function creationContext(generatedEntityId: string) {
  return {
    userId: USER_ID,
    generatedEntityId,
    timestamp: TIMESTAMP,
  };
}

const domain = createGrowthDomainCandidate(
  creationContext("domain-1"),
  { name: "Development", order: 0 },
).entity;

const category = createGrowthCategoryCandidate(
  creationContext("category-1"),
  {
    name: "Programming",
    domainId: domain.id,
    order: 0,
  },
).entity;

const subcategory = createGrowthSubcategoryCandidate(
  creationContext("subcategory-1"),
  {
    name: "TypeScript",
    categoryId: category.id,
    order: 0,
  },
).entity;

const tag = createGrowthTagCandidate(
  creationContext("tag-1"),
  { name: "Learning" },
).entity;

const fixtures = [
  { kind: "domain", entity: domain },
  { kind: "category", entity: category },
  { kind: "subcategory", entity: subcategory },
  { kind: "tag", entity: tag },
] as const satisfies readonly GrowthReservationIdentityEntity[];

function reference(path: string) {
  return {
    id: path.split("/").at(-1),
    path,
    collection: (name: string) =>
      collection(`${path}/${name}`),
  };
}

function collection(path: string) {
  return {
    doc: (id: string) => reference(`${path}/${id}`),
  };
}

const database = {
  collection,
  doc: reference,
} as unknown as Firestore;

const transaction = {
  get: vi.fn(),
  create: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

const context: GrowthNameReservationLoadingContext = {
  userId: USER_ID,
  database,
  transaction: transaction as unknown as Transaction,
};

const holderResolver = vi.mocked(
  resolveGrowthNameReservationHolder,
);

function withChanges(
  input: GrowthReservationIdentityEntity,
  changes: Record<string, unknown>,
): GrowthReservationIdentityEntity {
  return {
    ...input,
    entity: {
      ...input.entity,
      ...changes,
    },
  } as GrowthReservationIdentityEntity;
}

function renamed(
  input: GrowthReservationIdentityEntity,
): GrowthReservationIdentityEntity {
  return withChanges(input, {
    name: "New Name",
    normalizedName: "new name",
  });
}

function queueReservation(
  input: GrowthReservationIdentityEntity,
  holderId?: string,
): string {
  const identity =
    deriveGrowthEntityReservationIdentity(input);

  const documentId =
    deriveGrowthOrganizationNameReservationId(identity);

  transaction.get.mockImplementationOnce(
    async (ref: DocumentReference) => {
      expect(ref.id).toBe(documentId);

      expect(ref.path).toBe(
        `users/${USER_ID}/growthUniqueKeys/${documentId}`,
      );

      return {
        id: documentId,
        exists: holderId !== undefined,
        ref,
        data: () =>
          holderId === undefined
            ? undefined
            : {
                id: documentId,
                userId: USER_ID,
                entityId: holderId,
                scope: identity.scope,
                normalizedName: identity.normalizedName,
                createdAt: TIMESTAMP,
              },
      };
    },
  );

  return documentId;
}

function expectNoWrites(): void {
  expect(transaction.create).not.toHaveBeenCalled();
  expect(transaction.set).not.toHaveBeenCalled();
  expect(transaction.update).not.toHaveBeenCalled();
  expect(transaction.delete).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
});

/* =========================================================
   Acquisition preparation: 20 tests
========================================================= */

describe.each(fixtures)("$kind acquisition", (input) => {
  it("prepares a missing destination", async () => {
    const documentId = queueReservation(input);

    const result =
      await prepareGrowthReservationAcquisition(context, input);

    expect(result.entityId).toBe(input.entity.id);
    expect(result.destination.status).toBe("missing");
    expect(result.destination.documentId).toBe(documentId);
    expect(holderResolver).not.toHaveBeenCalled();

    expectNoWrites();
  });

  it("validates an occupied destination before reporting a conflict", async () => {
    queueReservation(input, "other-entity");

    holderResolver.mockResolvedValueOnce(
      withChanges(input, { id: "other-entity" }),
    );

    await expect(
      prepareGrowthReservationAcquisition(context, input),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(holderResolver).toHaveBeenCalledTimes(1);

    expectNoWrites();
  });

  it("preserves holder corruption", async () => {
    queueReservation(input, "other-entity");

    const error = new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Missing persisted holder.",
    );

    holderResolver.mockRejectedValueOnce(error);

    await expect(
      prepareGrowthReservationAcquisition(context, input),
    ).rejects.toBe(error);

    expectNoWrites();
  });

  it("rejects an already owned reservation", async () => {
    queueReservation(input, input.entity.id);
    holderResolver.mockResolvedValueOnce(input);

    await expect(
      prepareGrowthReservationAcquisition(context, input),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoWrites();
  });

  it("rejects mismatched ownership before reading", async () => {
    await expect(
      prepareGrowthReservationAcquisition(
        context,
        withChanges(input, { userId: "other-user" }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(transaction.get).not.toHaveBeenCalled();

    expectNoWrites();
  });
});

/* =========================================================
   Ownership preparation: 20 tests
========================================================= */

describe.each(fixtures)("$kind ownership", (input) => {
  it("prepares an owned reservation", async () => {
    const documentId =
      queueReservation(input, input.entity.id);

    const result =
      await prepareGrowthReservationOwnership(context, input);

    expect(result.entityId).toBe(input.entity.id);
    expect(result.source.status).toBe("existing");
    expect(result.source.documentId).toBe(documentId);
    expect(holderResolver).not.toHaveBeenCalled();

    expectNoWrites();
  });

  it("preserves archived entity ownership", async () => {
    queueReservation(input, input.entity.id);

    const result =
      await prepareGrowthReservationOwnership(
        context,
        withChanges(input, { archivedAt: TIMESTAMP }),
      );

    expect(result.source.reservation.entityId).toBe(
      input.entity.id,
    );

    expectNoWrites();
  });

  it("rejects a missing expected reservation", async () => {
    queueReservation(input);

    await expect(
      prepareGrowthReservationOwnership(context, input),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoWrites();
  });

  it("rejects an incorrectly owned reservation", async () => {
    queueReservation(input, "other-entity");

    await expect(
      prepareGrowthReservationOwnership(context, input),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoWrites();
  });

  it("rejects mismatched entity ownership before reading", async () => {
    await expect(
      prepareGrowthReservationOwnership(
        context,
        withChanges(input, { userId: "other-user" }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(transaction.get).not.toHaveBeenCalled();
  });
});

/* =========================================================
   Transition preparation: 44 tests
========================================================= */

describe.each(fixtures)("$kind transition", (input) => {
  it("reuses the source for an unchanged identity", async () => {
    queueReservation(input, input.entity.id);

    const result =
      await prepareGrowthReservationTransition(
        context,
        input,
        input,
      );

    expect(result.changed).toBe(false);
    expect(result.destination).toBe(result.source);
    expect(transaction.get).toHaveBeenCalledTimes(1);

    expectNoWrites();
  });

  it("preserves a capitalization-only rename", async () => {
    queueReservation(input, input.entity.id);

    const candidate = withChanges(input, {
      name: input.entity.name.toUpperCase(),
    });

    const result =
      await prepareGrowthReservationTransition(
        context,
        input,
        candidate,
      );

    expect(result.changed).toBe(false);
    expect(result.destination).toBe(result.source);
    expect(transaction.get).toHaveBeenCalledTimes(1);
  });

  it("preserves a non-identity update", async () => {
    queueReservation(input, input.entity.id);

    const result =
      await prepareGrowthReservationTransition(
        context,
        input,
        withChanges(input, {
          description: "Updated description",
        }),
      );

    expect(result.changed).toBe(false);
    expect(transaction.get).toHaveBeenCalledTimes(1);
  });

  it("prepares a canonical rename", async () => {
    const candidate = renamed(input);

    const sourceId =
      queueReservation(input, input.entity.id);

    const destinationId = queueReservation(candidate);

    const result =
      await prepareGrowthReservationTransition(
        context,
        input,
        candidate,
      );

    expect(result.changed).toBe(true);
    expect(result.source.documentId).toBe(sourceId);
    expect(result.destination.documentId).toBe(destinationId);
    expect(result.destination.status).toBe("missing");
    expect(transaction.get).toHaveBeenCalledTimes(2);

    expectNoWrites();
  });

  it("rejects an occupied destination with a legitimate holder", async () => {
    const candidate = renamed(input);

    queueReservation(input, input.entity.id);
    queueReservation(candidate, "other-entity");

    holderResolver.mockResolvedValueOnce(
      withChanges(candidate, { id: "other-entity" }),
    );

    await expect(
      prepareGrowthReservationTransition(
        context,
        input,
        candidate,
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });

    expect(holderResolver).toHaveBeenCalledTimes(1);

    expectNoWrites();
  });

  it("preserves destination holder corruption", async () => {
    const candidate = renamed(input);

    queueReservation(input, input.entity.id);
    queueReservation(candidate, "other-entity");

    const error = new GrowthDomainError(
      "INTEGRITY_ERROR",
      "Invalid destination holder.",
    );

    holderResolver.mockRejectedValueOnce(error);

    await expect(
      prepareGrowthReservationTransition(
        context,
        input,
        candidate,
      ),
    ).rejects.toBe(error);

    expectNoWrites();
  });

  it("rejects a second reservation owned by the same entity", async () => {
    const candidate = renamed(input);

    queueReservation(input, input.entity.id);
    queueReservation(candidate, input.entity.id);

    holderResolver.mockResolvedValueOnce(candidate);

    await expect(
      prepareGrowthReservationTransition(
        context,
        input,
        candidate,
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expectNoWrites();
  });

  it("stops when source ownership is invalid", async () => {
    queueReservation(input);

    await expect(
      prepareGrowthReservationTransition(
        context,
        input,
        renamed(input),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(transaction.get).toHaveBeenCalledTimes(1);
    expect(holderResolver).not.toHaveBeenCalled();

    expectNoWrites();
  });

  it("rejects a changed entity identifier", async () => {
    await expect(
      prepareGrowthReservationTransition(
        context,
        input,
        withChanges(input, { id: "other-entity" }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(transaction.get).not.toHaveBeenCalled();
  });

  it("rejects a changed candidate owner", async () => {
    await expect(
      prepareGrowthReservationTransition(
        context,
        input,
        withChanges(input, { userId: "other-user" }),
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(transaction.get).not.toHaveBeenCalled();
  });

  it("preserves archive transitions without transferring", async () => {
    queueReservation(input, input.entity.id);

    const result =
      await prepareGrowthReservationTransition(
        context,
        input,
        withChanges(input, { archivedAt: TIMESTAMP }),
      );

    expect(result.changed).toBe(false);
    expect(transaction.get).toHaveBeenCalledTimes(1);

    expectNoWrites();
  });
});

/* =========================================================
   Parent scope transitions: 3 tests
========================================================= */

describe("reservation scope transitions", () => {
  it("prepares a category move", async () => {
    const input = {
      kind: "category",
      entity: category,
    } as const;

    const candidate = withChanges(input, {
      domainId: "domain-2",
    });

    queueReservation(input, category.id);
    queueReservation(candidate);

    const result =
      await prepareGrowthReservationTransition(
        context,
        input,
        candidate,
      );

    expect(result.changed).toBe(true);

    expect(result.destination.identity.scope).toEqual({
      kind: "category",
      domainId: "domain-2",
    });

    expectNoWrites();
  });

  it("prepares a subcategory move", async () => {
    const input = {
      kind: "subcategory",
      entity: subcategory,
    } as const;

    const candidate = withChanges(input, {
      categoryId: "category-2",
    });

    queueReservation(input, subcategory.id);
    queueReservation(candidate);

    const result =
      await prepareGrowthReservationTransition(
        context,
        input,
        candidate,
      );

    expect(result.changed).toBe(true);

    expect(result.destination.identity.scope).toEqual({
      kind: "subcategory",
      categoryId: "category-2",
    });

    expectNoWrites();
  });

  it("rejects a transition between entity kinds", async () => {
    await expect(
      prepareGrowthReservationTransition(
        context,
        { kind: "domain", entity: domain },
        { kind: "tag", entity: tag },
      ),
    ).rejects.toMatchObject({
      code: "INTEGRITY_ERROR",
    });

    expect(transaction.get).not.toHaveBeenCalled();

    expectNoWrites();
  });
});

/* =========================================================
   Infrastructure failures: 3 tests
========================================================= */

describe("reservation preparation infrastructure failures", () => {
  it("preserves reservation loading failures", async () => {
    const error = new Error("Firestore unavailable.");

    transaction.get.mockRejectedValueOnce(error);

    await expect(
      prepareGrowthReservationAcquisition(context, fixtures[0]),
    ).rejects.toBe(error);

    expectNoWrites();
  });

  it("preserves destination loading failures", async () => {
    const input = fixtures[0];

    queueReservation(input, input.entity.id);

    const error = new Error("Destination read failed.");

    transaction.get.mockRejectedValueOnce(error);

    await expect(
      prepareGrowthReservationTransition(
        context,
        input,
        renamed(input),
      ),
    ).rejects.toBe(error);

    expectNoWrites();
  });

  it("preserves holder infrastructure failures", async () => {
    const input = fixtures[0];

    queueReservation(input, "other-entity");

    const error = new Error("Holder read failed.");

    holderResolver.mockRejectedValueOnce(error);

    await expect(
      prepareGrowthReservationAcquisition(context, input),
    ).rejects.toBe(error);

    expectNoWrites();
  });
});
