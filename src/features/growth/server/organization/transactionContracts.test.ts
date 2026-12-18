import {
  describe,
  expectTypeOf,
  it,
} from "vitest";

import type {
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

import type {
  GrowthOrganizationOperation,
  GrowthOrganizationCreateOperation,
  GrowthOrganizationVersionedOperation,
} from "@/types/growth/organizationOperations";

import type {
  GrowthOrganizationRequestFor,
  GrowthOrganizationResultFor,
} from "@/lib/validation/growth/organizationRegistry";

import type {
  GrowthOrganizationExecutionIdentity,
  GrowthOrganizationExecutionContext,
  GrowthOrganizationMutationHandler,
  GrowthOrganizationMutationHandlerRegistry,
  GrowthOrganizationTransactionInput,
  GrowthOrganizationTransactionDependencies,
  GrowthOrganizationTransactionRunner,
} from "./transactionContracts";

type CreateDomainContext =
  GrowthOrganizationExecutionContext<
    "organization.createDomain"
  >;

type UpdateDomainContext =
  GrowthOrganizationExecutionContext<
    "organization.updateDomain"
  >;

type MoveCategoryContext =
  GrowthOrganizationExecutionContext<
    "organization.moveCategory"
  >;

type CreateDomainHandler =
  GrowthOrganizationMutationHandler<
    "organization.createDomain"
  >;

type UpdateDomainHandler =
  GrowthOrganizationMutationHandler<
    "organization.updateDomain"
  >;

describe("Growth organization execution identity", () => {
  it("requires a user identifier", () => {
    expectTypeOf<
      GrowthOrganizationExecutionIdentity["userId"]
    >().toEqualTypeOf<string>();
  });

  it("requires a stable timestamp", () => {
    expectTypeOf<
      GrowthOrganizationExecutionIdentity["timestamp"]
    >().toEqualTypeOf<string>();
  });
});

describe("Growth organization execution contexts", () => {
  it("preserves the creation operation discriminator", () => {
    expectTypeOf<
      CreateDomainContext["operationType"]
    >().toEqualTypeOf<"organization.createDomain">();
  });

  it("preserves the update operation discriminator", () => {
    expectTypeOf<
      UpdateDomainContext["operationType"]
    >().toEqualTypeOf<"organization.updateDomain">();
  });

  it("preserves the movement operation discriminator", () => {
    expectTypeOf<
      MoveCategoryContext["operationType"]
    >().toEqualTypeOf<"organization.moveCategory">();
  });

  it("preserves the creation request contract", () => {
    expectTypeOf<
      CreateDomainContext["request"]
    >().toEqualTypeOf<
      Readonly<
        GrowthOrganizationRequestFor<
          "organization.createDomain"
        >
      >
    >();
  });

  it("preserves the update request contract", () => {
    expectTypeOf<
      UpdateDomainContext["request"]
    >().toEqualTypeOf<
      Readonly<
        GrowthOrganizationRequestFor<
          "organization.updateDomain"
        >
      >
    >();
  });

  it("preserves the movement request contract", () => {
    expectTypeOf<
      MoveCategoryContext["request"]
    >().toEqualTypeOf<
      Readonly<
        GrowthOrganizationRequestFor<
          "organization.moveCategory"
        >
      >
    >();
  });

  it("uses the native Firebase Admin database", () => {
    expectTypeOf<
      CreateDomainContext["database"]
    >().toEqualTypeOf<Firestore>();

    expectTypeOf<
      UpdateDomainContext["database"]
    >().toEqualTypeOf<Firestore>();
  });

  it("uses the native Firebase Admin transaction", () => {
    expectTypeOf<
      CreateDomainContext["transaction"]
    >().toEqualTypeOf<Transaction>();
  });

  it("requires generated identifiers for creation", () => {
    expectTypeOf<
      GrowthOrganizationExecutionContext<
        GrowthOrganizationCreateOperation
      >["generatedEntityId"]
    >().toEqualTypeOf<string>();
  });

  it("excludes generated identifiers from versioned mutations", () => {
    expectTypeOf<
      GrowthOrganizationExecutionContext<
        GrowthOrganizationVersionedOperation
      >["generatedEntityId"]
    >().toEqualTypeOf<undefined>();
  });

  it("rejects creation contexts without generated identifiers", () => {
    expectTypeOf<
      Omit<CreateDomainContext, "generatedEntityId">
    >().not.toExtend<CreateDomainContext>();
  });

  it("rejects generated identifiers on update contexts", () => {
    expectTypeOf<
      Omit<UpdateDomainContext, "generatedEntityId"> & {
        generatedEntityId: string;
      }
    >().not.toExtend<UpdateDomainContext>();
  });

  it("rejects unrelated operation contexts", () => {
    expectTypeOf<
      CreateDomainContext
    >().not.toExtend<UpdateDomainContext>();
  });
});

describe("Growth organization mutation handlers", () => {
  it("accepts the exact creation context", () => {
    expectTypeOf<
      Parameters<CreateDomainHandler>[0]
    >().toEqualTypeOf<CreateDomainContext>();
  });

  it("accepts the exact update context", () => {
    expectTypeOf<
      Parameters<UpdateDomainHandler>[0]
    >().toEqualTypeOf<UpdateDomainContext>();
  });

  it("returns the exact creation result", () => {
    expectTypeOf<
      Awaited<ReturnType<CreateDomainHandler>>
    >().toEqualTypeOf<
      GrowthOrganizationResultFor<
        "organization.createDomain"
      >
    >();
  });

  it("returns the exact update result", () => {
    expectTypeOf<
      Awaited<ReturnType<UpdateDomainHandler>>
    >().toEqualTypeOf<
      GrowthOrganizationResultFor<
        "organization.updateDomain"
      >
    >();
  });

  it("rejects an unrelated mutation handler", () => {
    expectTypeOf<
      CreateDomainHandler
    >().not.toExtend<UpdateDomainHandler>();
  });
});

describe("Growth organization transaction inputs", () => {
  it("requires runtime request validation", () => {
    expectTypeOf<
      GrowthOrganizationTransactionInput<
        "organization.createDomain"
      >["request"]
    >().toEqualTypeOf<unknown>();
  });

  it("preserves the selected handler contract", () => {
    expectTypeOf<
      GrowthOrganizationTransactionInput<
        "organization.createDomain"
      >["handler"]
    >().toEqualTypeOf<CreateDomainHandler>();
  });
});

describe("Growth organization transaction dependencies", () => {
  it("uses native Firebase Admin Firestore", () => {
    expectTypeOf<
      GrowthOrganizationTransactionDependencies["database"]
    >().toEqualTypeOf<Firestore>();
  });

  it("requires a timestamp generator", () => {
    expectTypeOf<
      GrowthOrganizationTransactionDependencies["createTimestamp"]
    >().toEqualTypeOf<() => string>();
  });

  it("restricts identifier generation to creation operations", () => {
    expectTypeOf<
      GrowthOrganizationTransactionDependencies["generateEntityId"]
    >().toEqualTypeOf<
      (
        userId: string,
        operationType: GrowthOrganizationCreateOperation,
      ) => string
    >();
  });
});

describe("Growth organization handler registry", () => {
  it("covers every supported organization operation", () => {
    expectTypeOf<
      keyof GrowthOrganizationMutationHandlerRegistry
    >().toEqualTypeOf<GrowthOrganizationOperation>();
  });

  it("preserves operation-specific handler types", () => {
    expectTypeOf<
      GrowthOrganizationMutationHandlerRegistry[
        "organization.createDomain"
      ]
    >().toEqualTypeOf<CreateDomainHandler>();
  });

  it("rejects an incomplete handler registry", () => {
    expectTypeOf<
      Omit<
        GrowthOrganizationMutationHandlerRegistry,
        "organization.createDomain"
      >
    >().not.toExtend<
      GrowthOrganizationMutationHandlerRegistry
    >();
  });
});

describe("Growth organization transaction runner", () => {
  it("preserves operation-specific results and rejects mismatched handlers", () => {
    function verifyRunnerContract(
      runner: GrowthOrganizationTransactionRunner,
      input: GrowthOrganizationTransactionInput<
        "organization.createDomain"
      >,
      updateInput: GrowthOrganizationTransactionInput<
        "organization.updateDomain"
      >,
      dependencies: GrowthOrganizationTransactionDependencies,
    ) {
      const result = runner(
        "organization.createDomain",
        input,
        dependencies,
      );

      expectTypeOf(result).toEqualTypeOf<
        Promise<
          Readonly<
            GrowthOrganizationResultFor<
              "organization.createDomain"
            >
          >
        >
      >();

      // @ts-expect-error The selected operation must determine the handler type.
      runner("organization.createDomain", updateInput, dependencies);
    }

    // Compile-time verification only.
    // Never invoke the function or initiate a transaction.
    expectTypeOf(
      verifyRunnerContract,
    ).toBeFunction();
  });
});
