import "server-only";

import {
  types as utilTypes,
} from "node:util";

import {
  growthPathSchema,
  growthPathStepSchema,
} from "@/lib/validation/growth/paths";

import {
  parseCanonicalGrowthDocument,
} from "@/features/growth/persistence/documentPreparation";

import {
  assertGrowthStoredEntityIntegrity,
} from "@/features/growth/persistence/entityIntegrity";

import {
  GrowthDomainError,
} from "@/features/growth/shared/mutationError";

import {
  assertGrowthPathStoredStructure,
} from "./pathMutationStructure";

import {
  assertGrowthPathReferenceIdentity,
  assertGrowthPathStepReferenceIdentity,
} from "./pathMutationReferences";

import type {
  GrowthLoadedPath,
  GrowthLoadedPathStep,
} from "./pathPersistence";

/* =========================================================
   Aggregate membership contracts
========================================================= */

export interface GrowthPathAggregateMembershipExpectation {
  readonly userId: string;
  readonly pathId: string;
}

export interface GrowthPathAggregateMembershipInput {
  readonly path: GrowthLoadedPath;
  readonly steps: readonly GrowthLoadedPathStep[];
}

/* =========================================================
   Aggregate membership integrity errors
========================================================= */

function membershipError(message: string): never {
  throw new GrowthDomainError(
    "INTEGRITY_ERROR",
    message,
  );
}

/* =========================================================
   Aggregate wrapper structural integrity
========================================================= */

function assertAggregateRecordStructure(
  value: unknown,
  requiredFields: readonly string[],
  label: string,
): void {
  if (
    value === null ||
    typeof value !== "object" ||
    utilTypes.isProxy(value)
  ) {
    membershipError(
      `${label} must be an ordinary data object.`,
    );
  }

  const prototype =
    Object.getPrototypeOf(value);

  if (
    prototype !== Object.prototype &&
    prototype !== null
  ) {
    membershipError(
      `${label} has an invalid prototype.`,
    );
  }

  const keys = Reflect.ownKeys(value);

  if (keys.length !== requiredFields.length) {
    membershipError(
      `${label} has an invalid property set.`,
    );
  }

  for (const key of keys) {
    if (
      typeof key !== "string" ||
      !requiredFields.includes(key)
    ) {
      membershipError(
        `${label} contains an unexpected property.`,
      );
    }

    const descriptor =
      Object.getOwnPropertyDescriptor(
        value,
        key,
      );

    if (
      descriptor === undefined ||
      !Object.hasOwn(descriptor, "value") ||
      descriptor.enumerable !== true
    ) {
      membershipError(
        `${label} contains an invalid property descriptor.`,
      );
    }
  }

  for (const field of requiredFields) {
    if (!Object.hasOwn(value, field)) {
      membershipError(
        `${label} is missing a required property.`,
      );
    }
  }
}

/* =========================================================
   Aggregate collection structural integrity
========================================================= */

function assertAggregateCollectionStructure(
  value: unknown,
): asserts value is readonly GrowthLoadedPathStep[] {
  if (
    value === null ||
    typeof value !== "object" ||
    utilTypes.isProxy(value) ||
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype
  ) {
    membershipError(
      "Development path aggregate steps must be an ordinary array.",
    );
  }

  const lengthDescriptor =
    Object.getOwnPropertyDescriptor(
      value,
      "length",
    );

  if (
    lengthDescriptor === undefined ||
    !Object.hasOwn(lengthDescriptor, "value") ||
    lengthDescriptor.enumerable !== false ||
    !Number.isSafeInteger(lengthDescriptor.value) ||
    lengthDescriptor.value < 0
  ) {
    membershipError(
      "Development path aggregate has an invalid collection length.",
    );
  }

  const length: number =
    lengthDescriptor.value;

  const keys = Reflect.ownKeys(value);

  if (keys.length !== length + 1) {
    membershipError(
      "Development path aggregate contains sparse or unexpected collection properties.",
    );
  }

  for (const key of keys) {
    if (key === "length") {
      continue;
    }

    if (typeof key !== "string") {
      membershipError(
        "Development path aggregate contains a symbol collection property.",
      );
    }

    const index = Number(key);

    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index >= length ||
      String(index) !== key
    ) {
      membershipError(
        "Development path aggregate contains an invalid collection index.",
      );
    }

    const descriptor =
      Object.getOwnPropertyDescriptor(
        value,
        key,
      );

    if (
      descriptor === undefined ||
      !Object.hasOwn(descriptor, "value") ||
      descriptor.enumerable !== true
    ) {
      membershipError(
        "Development path aggregate contains an invalid collection descriptor.",
      );
    }
  }
}

/* =========================================================
   Authoritative parent membership
========================================================= */

function assertParentMembership(
  loaded: GrowthLoadedPath,
  expectation: GrowthPathAggregateMembershipExpectation,
): void {
  assertAggregateRecordStructure(
    loaded,
    ["entity", "reference"],
    "Development path aggregate parent wrapper",
  );

  assertGrowthPathStoredStructure(
    loaded.entity,
  );

  const entity = parseCanonicalGrowthDocument(
    loaded.entity,
    growthPathSchema,
  );

  assertGrowthStoredEntityIntegrity(
    entity,
    {
      documentId: expectation.pathId,
      userId: expectation.userId,
    },
  );

  assertGrowthPathReferenceIdentity(
    loaded.reference,
    {
      entityId: expectation.pathId,
      userId: expectation.userId,
    },
  );
}

/* =========================================================
   Authoritative step membership
========================================================= */

function assertStepMembership(
  loaded: GrowthLoadedPathStep,
  expectation: GrowthPathAggregateMembershipExpectation,
): string {
  assertAggregateRecordStructure(
    loaded,
    ["entity", "reference"],
    "Development path aggregate step wrapper",
  );

  assertGrowthPathStoredStructure(
    loaded.entity,
  );

  const entity = parseCanonicalGrowthDocument(
    loaded.entity,
    growthPathStepSchema,
  );

  assertGrowthStoredEntityIntegrity(
    entity,
    {
      documentId: entity.id,
      userId: expectation.userId,
    },
  );

  assertGrowthPathStepReferenceIdentity(
    loaded.reference,
    {
      entityId: entity.id,
      userId: expectation.userId,
    },
  );

  if (entity.pathId !== expectation.pathId) {
    membershipError(
      "Development path aggregate contains a step belonging to another path.",
    );
  }

  return entity.id;
}

/* =========================================================
   Complete aggregate membership assertion
========================================================= */

export function assertGrowthPathAggregateMembership(
  input: GrowthPathAggregateMembershipInput,
  expectation: GrowthPathAggregateMembershipExpectation,
): void {
  assertAggregateRecordStructure(
    input,
    ["path", "steps"],
    "Development path aggregate input",
  );

  assertAggregateRecordStructure(
    expectation,
    ["userId", "pathId"],
    "Development path aggregate expectation",
  );

  assertParentMembership(
    input.path,
    expectation,
  );

  assertAggregateCollectionStructure(
    input.steps,
  );

  const identifiers = new Set<string>();

  for (
    let index = 0;
    index < input.steps.length;
    index += 1
  ) {
    const identifier = assertStepMembership(
      input.steps[index],
      expectation,
    );

    if (identifiers.has(identifier)) {
      membershipError(
        "Development path aggregate contains duplicate step identifiers.",
      );
    }

    identifiers.add(identifier);
  }
}
