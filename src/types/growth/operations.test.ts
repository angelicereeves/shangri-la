import {
  describe,
  expect,
  expectTypeOf,
  it,
} from "vitest";

import {
  GROWTH_OPERATION_NAMESPACES,
} from "./operations";

import {
  GROWTH_ERROR_CODES,
} from "./errors";

import type {
  GrowthOperationType,
  GrowthMutationRequest,
  GrowthVersionedMutationPayload,
  GrowthEntityMutationResult,
  GrowthOperationReceipt,
  GrowthReceiptResolution,
} from "./operations";

import type {
  GrowthMutationResponse,
} from "./errors";

describe("Growth operation contracts", () => {
  it("defines unique operation namespaces", () => {
    expect(
      new Set(GROWTH_OPERATION_NAMESPACES).size,
    ).toBe(GROWTH_OPERATION_NAMESPACES.length);
  });

  it("supports namespaced operations", () => {
    const operation: GrowthOperationType =
      "practice.finishTimer";

    expect(operation).toBe("practice.finishTimer");
  });

  it("rejects unsupported operation namespaces", () => {
    const verify = () => {
      // @ts-expect-error Unsupported namespace.
      const operation: GrowthOperationType =
        "unknown.create";

      return operation;
    };

    expect(typeof verify).toBe("function");
  });

  it("preserves operation-specific payload contracts", () => {
    type Request = GrowthMutationRequest<
      "skill.update",
      { title: string }
    >;

    expectTypeOf<Request["operationType"]>()
      .toEqualTypeOf<"skill.update">();

    expectTypeOf<Request["payload"]>()
      .toEqualTypeOf<{ title: string }>();
  });

  it("does not accept ownership in the request envelope", () => {
    type Request = GrowthMutationRequest<
      "skill.create",
      { title: string }
    >;

    expectTypeOf<
      Extract<keyof Request, "userId">
    >().toBeNever();
  });

  it("requires expected versions for versioned payloads", () => {
    expectTypeOf<
      GrowthVersionedMutationPayload["expectedVersion"]
    >().toEqualTypeOf<number>();
  });

  it("distinguishes changed and unchanged results", () => {
    expectTypeOf<
      GrowthEntityMutationResult["changed"]
    >().toEqualTypeOf<boolean>();
  });

  it("preserves operation-specific receipt results", () => {
    type Receipt = GrowthOperationReceipt<
      "skill.create",
      GrowthEntityMutationResult
    >;

    expectTypeOf<Receipt["result"]>()
      .toEqualTypeOf<
        Readonly<GrowthEntityMutationResult>
      >();
  });

  it("defines three receipt resolution states", () => {
    expectTypeOf<
      GrowthReceiptResolution<string>["state"]
    >().toEqualTypeOf<
      "not-found" | "replay" | "conflict"
    >();
  });

  it("defines unique public error codes", () => {
    expect(
      new Set(GROWTH_ERROR_CODES).size,
    ).toBe(GROWTH_ERROR_CODES.length);
  });

  it("supports successful mutation responses", () => {
    const response: GrowthMutationResponse<string> = {
      success: true,
      data: "entity-1",
    };

    expect(response.data).toBe("entity-1");
  });

  it("supports structured mutation failures", () => {
    const response: GrowthMutationResponse<string> = {
      success: false,
      error: {
        code: "VERSION_CONFLICT",
        message: "Record changed.",
      },
    };

    expect(response.error.code)
      .toBe("VERSION_CONFLICT");
  });

  it("supports field-level validation failures", () => {
    const response: GrowthMutationResponse<string> = {
      success: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "Invalid input.",
        fieldErrors: [
          {
            path: ["payload", "title"],
            message: "Title is required.",
          },
        ],
      },
    };

    expect(response.error.fieldErrors)
      .toHaveLength(1);
  });

  it("protects receipt identity at compile time", () => {
    const verify = (
      receipt: GrowthOperationReceipt<
        "skill.create",
        string
      >,
    ) => {
      // @ts-expect-error Receipt identity is immutable.
      receipt.id = "different";

      // @ts-expect-error Receipt ownership is immutable.
      receipt.userId = "different";

      // @ts-expect-error Fingerprints are immutable.
      receipt.requestFingerprint = "different";
    };

    expect(typeof verify).toBe("function");
  });
});
