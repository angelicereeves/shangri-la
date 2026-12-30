import type { z } from "zod";

import {
  relationshipApiRequestSchema,
  type RelationshipApiOperation,
  type RelationshipApiRequestInput,
} from "@/lib/validation/relationship/api";

import {
  RelationshipClientError,
} from "./relationshipClientError";

import {
  getRelationshipContextualResponseSchema,
} from "./relationshipContextualResponseRegistry";

import {
  type RelationshipOperationResult,
  type RelationshipParsedOperationInput,
} from "./relationshipResponseRegistry";

import {
  type RelationshipRequestOptions,
  type RelationshipTransport,
} from "./relationshipTransport";

import {
  relationshipTransport,
} from "./relationshipTransportBinding";

export type RelationshipServiceRequest<
  Operation extends RelationshipApiOperation,
> = Extract<
  RelationshipApiRequestInput,
  { operation: Operation }
>;

export function createRelationshipService(
  transport: RelationshipTransport,
) {
  return async function execute<
    Request extends RelationshipApiRequestInput,
  >(
    request: Request,
    options: RelationshipRequestOptions,
  ): Promise<
    RelationshipOperationResult<Request["operation"]>
  > {
    if (options.signal?.aborted) {
      throw new RelationshipClientError(
        "REQUEST_ABORTED",
      );
    }

    if (
      typeof options.expectedUserId !== "string" ||
      options.expectedUserId.trim().length === 0
    ) {
      throw new RelationshipClientError(
        "UNAUTHENTICATED",
      );
    }

    const parsed =
      relationshipApiRequestSchema.safeParse(request);

    if (!parsed.success) {
      throw new RelationshipClientError(
        "VALIDATION_FAILED",
      );
    }

    type Operation = Request["operation"];

    /*
     * The runtime discriminated-union validation above
     * establishes the operation/input association.
     *
     * TypeScript cannot retain that association through
     * a generic indexed access, so narrow it here.
     */
    const operation =
      parsed.data.operation as Operation;

    const input =
      parsed.data.input as
        RelationshipParsedOperationInput<Operation>;

    const requestOptions: RelationshipRequestOptions = {
      expectedUserId: options.expectedUserId,
      signal: options.signal,
    };

    const resultSchema =
      getRelationshipContextualResponseSchema(
        operation,
        input,
        requestOptions.expectedUserId,
      );

    /*
     * The contextual registry guarantees the response schema
     * corresponds to the validated operation.
     *
     * Normalize the schema's generic type at this boundary
     * because TypeScript cannot resolve Zod's internal
     * generic constraints through the indexed registry.
     *
     * The original contextual schema and all runtime
     * refinements remain unchanged.
     */
    const contextualSchema =
      resultSchema as unknown as z.ZodType<
        RelationshipOperationResult<Operation>
      >;

    return transport(
      parsed.data,
      contextualSchema,
      requestOptions,
    );
  };
}

export type RelationshipService =
  ReturnType<typeof createRelationshipService>;

export const executeRelationshipRequest:
  RelationshipService =
    createRelationshipService(
      relationshipTransport,
    );
