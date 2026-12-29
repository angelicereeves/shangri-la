import {
  describe,
  expectTypeOf,
  it,
} from "vitest";

import type {
  Firestore,
  Transaction,
  DocumentReference,
} from "firebase-admin/firestore";

import type {
  GrowthOrganizationExecutionContext,
} from "./transactionContracts";

import type {
  GrowthDocumentLoadingContext,
  GrowthDocumentArchivePolicy,
  GrowthMutationTargetLoadingPolicy,
  GrowthReferenceLoadingPolicy,
  GrowthDocumentLoadingPolicy,
  GrowthDocumentLoadingInput,
  GrowthLoadedDocument,
} from "./documentLoadingContracts";

/* =========================================================
   Loading context
========================================================= */

describe("Growth document loading context", () => {
  it("requires a user identifier", () => {
    expectTypeOf<
      GrowthDocumentLoadingContext["userId"]
    >().toEqualTypeOf<string>();
  });

  it("requires native Firestore", () => {
    expectTypeOf<
      GrowthDocumentLoadingContext["database"]
    >().toEqualTypeOf<Firestore>();
  });

  it("requires only authoritative transaction reads", () => {
    expectTypeOf<
      GrowthDocumentLoadingContext["transaction"]
    >().toEqualTypeOf<Pick<Transaction, "get">>();
  });

  it("accepts native transactions for document loading", () => {
    expectTypeOf<Transaction>().toExtend<
      GrowthDocumentLoadingContext["transaction"]
    >();
  });

  it("rejects transaction implementations without get", () => {
    expectTypeOf<Pick<Transaction, "set">>().not.toExtend<
      GrowthDocumentLoadingContext["transaction"]
    >();
  });

  it("accepts creation execution contexts", () => {
    expectTypeOf<
      GrowthOrganizationExecutionContext<
        "organization.createDomain"
      >
    >().toExtend<GrowthDocumentLoadingContext>();
  });

  it("accepts versioned execution contexts", () => {
    expectTypeOf<
      GrowthOrganizationExecutionContext<
        "organization.updateDomain"
      >
    >().toExtend<GrowthDocumentLoadingContext>();
  });

  it("rejects contexts without a transaction", () => {
    expectTypeOf<
      Omit<GrowthDocumentLoadingContext, "transaction">
    >().not.toExtend<GrowthDocumentLoadingContext>();
  });

  it("rejects contexts without a database", () => {
    expectTypeOf<
      Omit<GrowthDocumentLoadingContext, "database">
    >().not.toExtend<GrowthDocumentLoadingContext>();
  });
});

/* =========================================================
   Loading policies
========================================================= */

describe("Growth document loading policies", () => {
  it("supports exactly three archive policies", () => {
    expectTypeOf<
      GrowthDocumentArchivePolicy
    >().toEqualTypeOf<
      "any" | "active" | "archived"
    >();
  });

  it("requires an expected version for mutation targets", () => {
    expectTypeOf<
      GrowthMutationTargetLoadingPolicy["expectedVersion"]
    >().toEqualTypeOf<number>();
  });

  it("rejects mutation targets without expected versions", () => {
    expectTypeOf<
      Omit<
        GrowthMutationTargetLoadingPolicy,
        "expectedVersion"
      >
    >().not.toExtend<GrowthDocumentLoadingPolicy>();
  });

  it("does not require expected versions for references", () => {
    expectTypeOf<
      GrowthReferenceLoadingPolicy["expectedVersion"]
    >().toEqualTypeOf<undefined>();
  });

  it("rejects version requirements on references", () => {
    expectTypeOf<
      {
        purpose: "reference";
        archive: "active";
        expectedVersion: number;
      }
    >().not.toExtend<GrowthDocumentLoadingPolicy>();
  });

  it("requires explicit archive policies", () => {
    expectTypeOf<
      {
        purpose: "reference";
      }
    >().not.toExtend<GrowthDocumentLoadingPolicy>();
  });

  it("rejects unsupported loading purposes", () => {
    expectTypeOf<
      {
        purpose: "unknown";
        archive: "any";
      }
    >().not.toExtend<GrowthDocumentLoadingPolicy>();
  });

  it("rejects unsupported archive policies", () => {
    expectTypeOf<
      {
        purpose: "reference";
        archive: "unknown";
      }
    >().not.toExtend<GrowthDocumentLoadingPolicy>();
  });

  it("preserves the policy discriminated union", () => {
    expectTypeOf<
      GrowthDocumentLoadingPolicy
    >().toEqualTypeOf<
      | GrowthMutationTargetLoadingPolicy
      | GrowthReferenceLoadingPolicy
    >();
  });
});

/* =========================================================
   Loading input and result contracts
========================================================= */

describe("Growth document loading inputs and results", () => {
  type ExampleEntity = {
    id: string;
    version: number;
    name: string;
  };

  it("requires an entity identifier", () => {
    expectTypeOf<
      GrowthDocumentLoadingInput["entityId"]
    >().toEqualTypeOf<string>();
  });

  it("requires a loading policy", () => {
    expectTypeOf<
      GrowthDocumentLoadingInput["policy"]
    >().toEqualTypeOf<GrowthDocumentLoadingPolicy>();
  });

  it("returns a native document reference", () => {
    expectTypeOf<
      GrowthLoadedDocument<ExampleEntity>["reference"]
    >().toEqualTypeOf<DocumentReference>();
  });

  it("returns a readonly entity", () => {
    expectTypeOf<
      GrowthLoadedDocument<ExampleEntity>["entity"]
    >().toEqualTypeOf<Readonly<ExampleEntity>>();
  });

  it("preserves the supplied entity type", () => {
    expectTypeOf<
      GrowthLoadedDocument<ExampleEntity>["entity"]["name"]
    >().toEqualTypeOf<string>();
  });
});
