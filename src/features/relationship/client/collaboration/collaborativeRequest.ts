import type { z } from "zod";

import {
  collaborativeMutationRequestSchema,
} from "@/lib/validation/relationship/collaboration";

import type {
  RelationshipServiceRequest,
} from "../relationshipService";

export type CollaborativeMutationInput = z.input<
  typeof collaborativeMutationRequestSchema
>;

export type CollaborativeRequest =
  RelationshipServiceRequest<"collaboration.execute">;

export type CollaborativeMutationTarget = Pick<
  CollaborativeMutationInput,
  "grantId" | "expectedGrantRevision" | "resource"
>;

export type CollaborativeMutationDraft = Pick<
  CollaborativeMutationInput,
  "operation" | "payload"
>;

export function createCollaborativeRequest(
  target: CollaborativeMutationTarget,
  draft: CollaborativeMutationDraft,
  mutationId: string,
): CollaborativeRequest {
  const input = collaborativeMutationRequestSchema.parse({
    mutationId,
    grantId: target.grantId,
    expectedGrantRevision: target.expectedGrantRevision,
    resource: target.resource,
    operation: draft.operation,
    payload: draft.payload,
  });

  return {
    operation: "collaboration.execute",
    input,
  };
}
