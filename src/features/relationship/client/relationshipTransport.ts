import { z } from "zod";

import {
  relationshipApiRequestSchema,
  type RelationshipApiRequestInput,
} from "@/lib/validation/relationship/api";

import {
  isRequestCancellationError,
  type RequestCancellationOptions,
} from "@/lib/utils/requestCancellation";

import {
  RelationshipClientError,
} from "./relationshipClientError";

import {
  relationshipApiFailureSchema,
  relationshipApiErrorStatus,
} from "./relationshipResponseEnvelope";

export interface RelationshipClientIdentity {
  readonly uid: string;

  getIdToken(
    forceRefresh?: boolean,
  ): Promise<string>;
}

export interface RelationshipTransportDependencies {
  readonly getCurrentUser:
    () => RelationshipClientIdentity | null;

  readonly fetch: typeof globalThis.fetch;
}

export interface RelationshipRequestOptions
  extends RequestCancellationOptions {
  readonly expectedUserId: string;
}

export function createRelationshipTransport(
  dependencies: RelationshipTransportDependencies,
) {
  return async function execute<
    Schema extends z.ZodType,
  >(
    request: RelationshipApiRequestInput,
    resultSchema: Schema,
    options: RelationshipRequestOptions,
  ): Promise<z.output<Schema>> {
    const { signal, expectedUserId } = options;

    function assertNotAborted(): void {
      if (signal?.aborted) {
        throw new RelationshipClientError(
          "REQUEST_ABORTED",
        );
      }
    }

    assertNotAborted();

    const user = dependencies.getCurrentUser();

    if (
      !user ||
      user.uid !== expectedUserId
    ) {
      throw new RelationshipClientError(
        "UNAUTHENTICATED",
      );
    }

    function assertCurrentAccount(): void {
      assertNotAborted();

      if (
        dependencies.getCurrentUser() !== user
      ) {
        throw new RelationshipClientError(
          "REQUEST_ABORTED",
        );
      }
    }

    const parsedRequest =
      relationshipApiRequestSchema.safeParse(request);

    if (!parsedRequest.success) {
      throw new RelationshipClientError(
        "VALIDATION_FAILED",
      );
    }

    // Capture the validated request before asynchronous work.
    // Never regenerate mutation identifiers during transport.
    const body = JSON.stringify(parsedRequest.data);

    let token: string;

    try {
      token = await user.getIdToken();
    } catch (error) {
      assertCurrentAccount();

      if (isRequestCancellationError(error)) {
        throw new RelationshipClientError(
          "REQUEST_ABORTED",
        );
      }

      throw new RelationshipClientError(
        "UNAUTHENTICATED",
      );
    }

    assertCurrentAccount();

    if (
      typeof token !== "string" ||
      token.trim().length === 0
    ) {
      throw new RelationshipClientError(
        "UNAUTHENTICATED",
      );
    }

    let response: Response;

    try {
      response = await dependencies.fetch(
        "/api/relationship",
        {
          method: "POST",

          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },

          body,
          signal,

          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
        },
      );
    } catch (error) {
      assertCurrentAccount();

      if (isRequestCancellationError(error)) {
        throw new RelationshipClientError(
          "REQUEST_ABORTED",
        );
      }

      throw new RelationshipClientError(
        "NETWORK_ERROR",
      );
    }

    assertCurrentAccount();

    let raw: unknown;

    try {
      raw = await response.json();
    } catch (error) {
      assertCurrentAccount();

      if (isRequestCancellationError(error)) {
        throw new RelationshipClientError(
          "REQUEST_ABORTED",
        );
      }

      throw new RelationshipClientError(
        "INVALID_RESPONSE",
        response.status,
      );
    }

    assertCurrentAccount();

    if (!response.ok) {
      const failure =
        relationshipApiFailureSchema.safeParse(raw);

      if (!failure.success) {
        throw new RelationshipClientError(
          "INVALID_RESPONSE",
          response.status,
        );
      }

      const { code } = failure.data.error;

      if (
        relationshipApiErrorStatus[code] !==
          response.status
      ) {
        throw new RelationshipClientError(
          "INVALID_RESPONSE",
          response.status,
        );
      }

      assertCurrentAccount();

      throw new RelationshipClientError(
        code,
        response.status,
      );
    }

    if (response.status !== 200) {
      throw new RelationshipClientError(
        "INVALID_RESPONSE",
        response.status,
      );
    }

    const successEnvelopeSchema = z.strictObject({
      ok: z.literal(true),
      data: z.unknown(),
    });

    const success =
      successEnvelopeSchema.safeParse(raw);

    if (
      !success.success ||
      !Object.hasOwn(success.data, "data")
    ) {
      throw new RelationshipClientError(
        "INVALID_RESPONSE",
        response.status,
      );
    }

    const result =
      resultSchema.safeParse(success.data.data);

    if (!result.success) {
      throw new RelationshipClientError(
        "INVALID_RESPONSE",
        response.status,
      );
    }

    assertCurrentAccount();

    return result.data;
  };
}

export type RelationshipTransport =
  ReturnType<typeof createRelationshipTransport>;
